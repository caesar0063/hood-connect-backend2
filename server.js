const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('uploads'));

// ==========================================
// CONSTANTS
// ==========================================
const RADIUS_KM = 150;
const PORT = process.env.PORT || 3000;

// ==========================================
// IN-MEMORY STORAGE
// ==========================================
const users = new Map(); // userId -> user data
const chatRooms = new Map(); // roomId -> room data
const studyMaterials = []; // Array of uploaded materials

// ==========================================
// UTILITY FUNCTIONS
// ==========================================
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's radius in kilometers
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
function toRadians(degrees) {
  return degrees * (Math.PI / 180);
}
function getUsersWithinRadius(userLat, userLon) {
  const nearbyUsers = [];
  users.forEach((user, userId) => {
    if (user.latitude && user.longitude) {
      const distance = calculateDistance(
        userLat,
        userLon,
        user.latitude,
        user.longitude
      );
      if (distance <= RADIUS_KM) {
        nearbyUsers.push({
          userId: user.userId,
          username: user.username,
          bio: user.bio || '',
          distance: Math.round(distance * 10) / 10,
          online: user.online || false
        });
      }
    }
  });
  return nearbyUsers;
}
function searchUsersByUsername(query) {
  const results = [];
  const searchTerm = query.toLowerCase().trim();
  if (!searchTerm) return results;
  users.forEach((user, userId) => {
    if (user.username.toLowerCase().includes(searchTerm)) {
      results.push({
        userId: user.userId,
        username: user.username,
        bio: user.bio || '',
        online: user.online || false
      });
    }
  });
  return results;
}

// ==========================================
// FILE UPLOAD CONFIGURATION
// ==========================================
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = 'uploads/';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${uuidv4()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});
const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = /pdf|doc|docx|txt|jpg|jpeg|png|mp4|mp3/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname && mimetype) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type'));
    }
  }
});

// ==========================================
// REST API ENDPOINTS
// ==========================================
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    message: 'Hood Connect Backend',
    radiusFilter: `${RADIUS_KM}km`,
    timestamp: new Date().toISOString()
  });
});

// Register user
app.post('/api/auth/register', (req, res) => {
  const { username, password, latitude, longitude, bio, gender, pic } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }
  let userExists = false;
  users.forEach(user => {
    if (user.username === username) {
      userExists = true;
    }
  });
  if (userExists) {
    return res.status(400).json({ error: 'Username already taken' });
  }
  const userId = uuidv4();
  const newUser = {
    userId,
    username,
    password, // In production, use hashed passwords!
    latitude,
    longitude,
    bio,
    gender,
    pic,
    online: true
  };
  users.set(userId, newUser);
  res.json({ success: true, userId, username });
});

// Login user
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Missing username or password' });
  let foundUser;
  users.forEach((user, userId) => {
    if (user.username === username && user.password === password) {
      foundUser = user;
      // Update online status (optional)
      user.online = true;
    }
  });
  if (!foundUser) return res.status(401).json({ error: 'Invalid credentials' });
  res.json({ success: true, userId: foundUser.userId, username: foundUser.username });
});

// Search users by username
app.get('/api/users/search', (req, res) => {
  const { q } = req.query;
  const results = searchUsersByUsername(q || '');
  res.json({ results });
});

// Get users within radius
app.post('/api/users/nearby', (req, res) => {
  const { latitude, longitude } = req.body;
  if (!latitude || !longitude) return res.status(400).json({ error: 'Missing lat/lng' });
  const usersNearby = getUsersWithinRadius(latitude, longitude);
  res.json({ users: usersNearby });
});

// Upload study materials
app.post('/api/materials/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  studyMaterials.push({
    file: req.file.filename,
    originalName: req.file.originalname,
    uploadedAt: new Date()
  });
  res.json({ success: true, filename: req.file.filename, url: `/uploads/${req.file.filename}` });
});

// List study materials
app.get('/api/materials/list', (req, res) => {
  res.json(studyMaterials);
});

// Create room
app.post('/api/rooms/create', (req, res) => {
  const { roomName, creatorId } = req.body;
  if (!roomName) return res.status(400).json({ error: 'Room name required' });
  const roomId = uuidv4();
  chatRooms.set(roomId, {
    roomId, roomName, creatorId,
    users: [],
    createdAt: new Date()
  });
  res.json({ success: true, roomId, roomName });
});

// Join room
app.post('/api/rooms/join', (req, res) => {
  const { roomId, userId } = req.body;
  const room = chatRooms.get(roomId);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  if (!room.users.includes(userId)) {
    room.users.push(userId);
  }
  res.json({ success: true, roomId });
});

// ==========================================
// SOCKET.IO CHAT LOGIC
// ==========================================
io.on('connection', (socket) => {
  let currentRoom = null;
  let username = null;

  socket.on('join', (data) => {
    const { room, userId } = data;
    if (currentRoom) socket.leave(currentRoom);
    currentRoom = room;
    username = (users.get(userId) || {}).username || 'anon';
    socket.join(room);
    io.to(room).emit('system', { message: `${username} joined ${room}` });
  });

  socket.on('chat', (data) => {
    if (currentRoom) {
      io.to(currentRoom).emit('chat', { username, text: data.text });
    }
  });

  socket.on('disconnect', () => {
    if (currentRoom) {
      io.to(currentRoom).emit('system', { message: `${username} left ${currentRoom}` });
    }
  });
});

// ==========================================
// START SERVER
// ==========================================
server.listen(PORT, () => {
  console.log(`Hood Connect Server running on port ${PORT}`);
});
