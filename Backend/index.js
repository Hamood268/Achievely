require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require('path')
const rateLimit = require('express-rate-limit')

const PORT = process.env.PORT;
const app = express();

const gameRoutes = require("./api/Routes/games");
const profileRoutes = require("./api/Routes/profiles");
const bannerRoutes = require("./api/Routes/banner");
const imageProxyRoute = require("./api/Routes/imageProxy");

const igdbRoutes = require('./api/Routes/v2/igdbRoutes')

// Middleware
app.use(cors());
app.use(express.json());

app.use(express.static(path.join(__dirname, '../Frontend')))

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../Frontend/index.html"));
});

app.get("/profile", (req, res) => {
  res.sendFile(path.join(__dirname, "../Frontend/profile.html"));
});

app.get("/library", (req, res) => {
  res.sendFile(path.join(__dirname, "../Frontend/library.html"));
});

app.get("/game", (req, res) => {
  res.sendFile(path.join(__dirname, "../Frontend/game.html"));
});

app.get("/calendar", (req, res) => {
  res.sendFile(path.join(__dirname, "../Frontend/calendar.html"));
});

app.get("/achievements", (req, res) => {
  res.sendFile(path.join(__dirname, "../Frontend/achievements.html"));
});

app.get("/docs", (req, res) => {
  res.sendFile(path.join(__dirname, "../Frontend/docs.html"));
});
app.get("/api-docs", (req, res) => {
  res.sendFile(path.join(__dirname, "../Frontend/api-docs.html"));
});



const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: 429,
    status: 'Too Many Requests',
    message: 'You are sending too many requests. Please slow down and try again later.'
  }
})

const imageLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { code: 429, status: 'Too Many Requests', message: 'Too many image requests. Please slow down.' }
})

// app.use('/api/v1/image-proxy', imageLimiter, imageProxyRoute)
app.use('/api/v1/image-proxy', imageProxyRoute)
app.use('/api/v1', limiter)
app.use("/api/v1", gameRoutes);
app.use("/api/v1", profileRoutes);
app.use("/api/v1", bannerRoutes);

// v2 Endpoints
app.use('/api/v2', limiter)
app.use("/api/v2", igdbRoutes);

// Wrong endpoint handler
app.use("/api", (req, res) => {
  res.status(404).json({
    code: 404,
    status: "Not Found",
    message: "This endpoint doesn't exist. Visit /api/docs for API documentation.",
  });
});


app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, "../Frontend/404.html"));
});

// Error handler
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);

  if (res.headersSent) return next(err);
  res.status(500).json({
    code: 500,
    status: "Internal Server Error",
    message: "Something went wrong",
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
