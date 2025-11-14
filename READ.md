# Hood Connect Backend

Node.js + Socket.IO backend for real-time university chat rooms, geo-user discovery, and study material sharing.

## Features
- Register/login users (in-memory demo, swap for a real DB in production)
- Real-time chat with rooms (Socket.IO)
- Study material upload (PDFs, docs, media)
- Discover users by username or within 150km radius
- Ready for deployment on Render, Heroku, or Railway

## Endpoints
- `POST /api/auth/register` - Register user
- `POST /api/auth/login` - Login user
- `GET /api/users/search?q={username}` - Search users
- `POST /api/users/nearby` - Users within 150km
- `POST /api/materials/upload` - Upload file (multipart/form-data)
- `GET /api/materials/list` - List study materials
- `POST /api/rooms/create` - Create chat room
- `POST /api/rooms/join` - Join chat room
- `GET /` - Health status

## WebSockets (Socket.IO)
- Channel-based real-time messages: join/send/receive

## Quick start

