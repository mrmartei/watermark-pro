import express from "express";
import { createServer as createViteServer } from "vite";
import { Pool } from "pg";
import path from "path";
import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import { UAParser } from "ua-parser-js";
import dotenv from "dotenv";

dotenv.config();

// Database Connection
const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error("CRITICAL ERROR: DATABASE_URL environment variable is not set.");
  console.error("Please add your Supabase connection string to the Secrets panel in AI Studio.");
} else {
  const maskedUrl = dbUrl.replace(/:([^@]+)@/, ":****@");
  console.log("Database URL detected:", maskedUrl);
}

const pool = new Pool({
  connectionString: dbUrl,
  ssl: dbUrl?.includes('supabase.co') ? {
    rejectUnauthorized: false
  } : undefined,
  connectionTimeoutMillis: 5000,
});

// Initialize Database Tables
async function initDb() {
  if (!process.env.DATABASE_URL) return;
  
  try {
    console.log("Initializing database...");
    const client = await pool.connect();
    try {
      await client.query(`
        CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

        CREATE TABLE IF NOT EXISTS analytics (
          id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
          page_visits BIGINT DEFAULT 0,
          images_processed BIGINT DEFAULT 0
        );

        INSERT INTO analytics (id, page_visits, images_processed) 
        VALUES (1, 0, 0)
        ON CONFLICT (id) DO NOTHING;

        CREATE TABLE IF NOT EXISTS users (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          username TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT DEFAULT 'user' CHECK (role IN ('user', 'admin')),
          images_processed BIGINT DEFAULT 0,
          created_at TIMESTAMPTZ DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS sessions (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          user_id UUID REFERENCES users(id) ON DELETE CASCADE,
          is_guest BOOLEAN DEFAULT true,
          device_type TEXT,
          location TEXT,
          images_processed BIGINT DEFAULT 0,
          is_terminated BOOLEAN DEFAULT false,
          created_at TIMESTAMPTZ DEFAULT now(),
          last_active TIMESTAMPTZ DEFAULT now()
        );

        CREATE TABLE IF NOT EXISTS feedback (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          user_id UUID REFERENCES users(id) ON DELETE SET NULL,
          session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
          message TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT now()
        );
      `);

      // Default Admin User
      await client.query(`
        INSERT INTO users (username, password_hash, role)
        VALUES ($1, $2, 'admin')
        ON CONFLICT (username) DO UPDATE 
        SET password_hash = EXCLUDED.password_hash, role = 'admin';
      `, ["themediaplace7@gmail.com", bcrypt.hashSync("lumen99devaccess", 10)]);
      console.log("Database initialized successfully");
    } finally {
      client.release();
    }
  } catch (err) {
    console.error("Database initialization failed:", err);
  }
}

// Helper to get device and location info
async function getSessionInfo(req: express.Request) {
  const ua = req.headers['user-agent'] || '';
  const parser = new UAParser(ua);
  const device = parser.getDevice();
  const os = parser.getOS();
  
  const deviceType = device.type 
    ? `${device.type} (${os.name} ${os.version})` 
    : `Desktop (${os.name} ${os.version})`;

  let location = "Unknown";
  try {
    const ip = (req.headers['x-forwarded-for'] as string || req.ip || '').split(',')[0].trim();
    if (ip && ip !== '::1' && ip !== '127.0.0.1') {
      const res = await fetch(`http://ip-api.com/json/${ip}`);
      const data = await res.json();
      if (data.status === 'success') {
        location = `${data.city}, ${data.country}`;
      }
    } else {
      location = "Localhost";
    }
  } catch (e) {
    console.error("Failed to get location", e);
  }

  return { deviceType, location };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Start DB init in background
  initDb().catch(err => console.error("Background DB init failed:", err));

  // Middleware to track session activity
  app.use(async (req, res, next) => {
    const sessionId = req.headers['x-session-id'] as string;
    if (sessionId) {
      try {
        await pool.query("UPDATE sessions SET last_active = NOW() WHERE id = $1", [sessionId]);
      } catch (e) {}
    }
    next();
  });

  app.get("/api/health", async (req, res) => {
    try {
      const client = await pool.connect();
      try {
        await client.query("SELECT 1");
        res.json({ status: "ok", database: "connected" });
      } finally {
        client.release();
      }
    } catch (err: any) {
      console.error("Health check database error:", err.message);
      res.status(503).json({ 
        status: "error", 
        database: "disconnected", 
        message: err.message,
        hint: "Check your DATABASE_URL and password in the Secrets panel."
      });
    }
  });

  app.get("/api/analytics", async (req, res) => {
    try {
      const result = await pool.query("SELECT * FROM analytics WHERE id = 1");
      res.json(result.rows[0]);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch analytics" });
    }
  });

  app.post("/api/analytics/visit", async (req, res) => {
    try {
      await pool.query("UPDATE analytics SET page_visits = page_visits + 1 WHERE id = 1");
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to record visit" });
    }
  });

  app.post("/api/analytics/process", async (req, res) => {
    const sessionId = req.headers['x-session-id'] as string;
    const { count } = req.body;
    
    if (typeof count !== 'number' || count <= 0) {
      return res.status(400).json({ error: "Invalid count" });
    }

    if (sessionId) {
      try {
        const sessionRes = await pool.query("SELECT * FROM sessions WHERE id = $1", [sessionId]);
        const session = sessionRes.rows[0];
        
        if (session) {
          if (session.is_terminated) {
            return res.status(401).json({ error: "Session terminated" });
          }

          // Guest limit check
          if (session.is_guest && (parseInt(session.images_processed) + count) > 3) {
            return res.status(403).json({ error: "Guest limit reached. Please sign up to process more images." });
          }

          // Update session stats
          await pool.query("UPDATE sessions SET images_processed = images_processed + $1 WHERE id = $2", [count, sessionId]);
          
          // Update user stats if not guest
          if (!session.is_guest && session.user_id) {
            await pool.query("UPDATE users SET images_processed = images_processed + $1 WHERE id = $2", [count, session.user_id]);
          }
        }
      } catch (err) {
        console.error("Process tracking error:", err);
      }
    }

    // Update global stats
    try {
      await pool.query("UPDATE analytics SET images_processed = images_processed + $1 WHERE id = 1", [count]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to update global stats" });
    }
  });

  // Auth Routes
  app.post("/api/auth/signup", async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "Missing fields" });
    
    try {
      console.log(`Attempting to sign up user: ${username}`);
      const hash = bcrypt.hashSync(password, 10);
      const result = await pool.query(
        "INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id",
        [username, hash]
      );
      console.log(`Successfully created user: ${username} with ID: ${result.rows[0].id}`);
      res.json({ success: true, userId: result.rows[0].id });
    } catch (e: any) {
      console.error("Signup error:", e.message);
      res.status(400).json({ error: e.message.includes("unique constraint") ? "Username already taken" : "Database error during signup" });
    }
  });

  app.post("/api/auth/login", async (req, res) => {
    try {
      const { username, password } = req.body;
      const result = await pool.query("SELECT * FROM users WHERE username = $1", [username]);
      const user = result.rows[0];
      
      if (!user || !bcrypt.compareSync(password, user.password_hash)) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      const { deviceType, location } = await getSessionInfo(req);
      const sessionResult = await pool.query(
        "INSERT INTO sessions (user_id, is_guest, device_type, location) VALUES ($1, false, $2, $3) RETURNING id",
        [user.id, deviceType, location]
      );
      
      res.json({ 
        success: true, 
        sessionId: sessionResult.rows[0].id, 
        user: { id: user.id, username: user.username, role: user.role } 
      });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({ error: "Internal server error during login" });
    }
  });

  app.post("/api/auth/guest", async (req, res) => {
    try {
      const { deviceType, location } = await getSessionInfo(req);
      const result = await pool.query(
        "INSERT INTO sessions (is_guest, device_type, location) VALUES (true, $1, $2) RETURNING id",
        [deviceType, location]
      );
      res.json({ success: true, sessionId: result.rows[0].id });
    } catch (err) {
      res.status(500).json({ error: "Failed to create guest session" });
    }
  });

  app.post("/api/auth/logout", async (req, res) => {
    const sessionId = req.headers['x-session-id'] as string;
    if (sessionId) {
      try {
        await pool.query("DELETE FROM sessions WHERE id = $1", [sessionId]);
      } catch (e) {}
    }
    res.json({ success: true });
  });

  app.post("/api/auth/change-password", async (req, res) => {
    const sessionId = req.headers['x-session-id'] as string;
    if (!sessionId) return res.status(401).json({ error: "No session" });
    
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) return res.status(400).json({ error: "Missing fields" });

    try {
      const sessionRes = await pool.query("SELECT * FROM sessions WHERE id = $1", [sessionId]);
      const session = sessionRes.rows[0];
      if (!session || session.is_guest) return res.status(401).json({ error: "Unauthorized" });

      const userRes = await pool.query("SELECT * FROM users WHERE id = $1", [session.user_id]);
      const user = userRes.rows[0];
      if (!user) return res.status(401).json({ error: "User not found" });

      if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
        return res.status(401).json({ error: "Incorrect current password" });
      }

      const newHash = bcrypt.hashSync(newPassword, 10);
      await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [newHash, user.id]);

      res.json({ success: true });
    } catch (err) {
      console.error("Change password error:", err);
      res.status(500).json({ error: "Failed to change password" });
    }
  });

  app.get("/api/auth/me", async (req, res) => {
    const sessionId = req.headers['x-session-id'] as string;
    if (!sessionId) return res.status(401).json({ error: "No session" });
    
    try {
      const sessionRes = await pool.query("SELECT * FROM sessions WHERE id = $1", [sessionId]);
      const session = sessionRes.rows[0];
      
      if (!session || session.is_guest) return res.status(401).json({ error: "Not logged in" });

      const userRes = await pool.query("SELECT id, username, role FROM users WHERE id = $1", [session.user_id]);
      const user = userRes.rows[0];
      
      if (!user) return res.status(401).json({ error: "User not found" });

      res.json({ user });
    } catch (err) {
      res.status(500).json({ error: "Failed to verify session" });
    }
  });

  app.post("/api/feedback", async (req, res) => {
    const sessionId = req.headers['x-session-id'] as string;
    const { message } = req.body;
    
    if (!message) return res.status(400).json({ error: "Message is required" });
    
    try {
      let userId = null;
      if (sessionId) {
        const sessionRes = await pool.query("SELECT user_id FROM sessions WHERE id = $1", [sessionId]);
        if (sessionRes.rows.length > 0) {
          userId = sessionRes.rows[0].user_id;
        }
      }
      await pool.query(
        "INSERT INTO feedback (user_id, session_id, message) VALUES ($1, $2, $3)",
        [userId, sessionId || null, message]
      );
      res.json({ success: true });
    } catch (err) {
      console.error("Feedback error:", err);
      res.status(500).json({ error: "Failed to submit feedback" });
    }
  });

  app.get("/api/auth/check", async (req, res) => {
    const sessionId = req.headers['x-session-id'] as string;
    if (!sessionId) return res.status(401).json({ error: "No session" });
    
    try {
      const sessionRes = await pool.query("SELECT * FROM sessions WHERE id = $1", [sessionId]);
      const session = sessionRes.rows[0];
      
      if (!session) return res.status(401).json({ error: "Session not found" });
      if (session.is_terminated) return res.status(401).json({ error: "Session terminated", terminated: true });

      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to check session" });
    }
  });

  // Admin Routes
  app.post("/api/admin/terminate", async (req, res) => {
    const adminSessionId = req.headers['x-session-id'] as string;
    const { targetSessionId } = req.body;

    try {
      const adminSessionRes = await pool.query("SELECT * FROM sessions WHERE id = $1", [adminSessionId]);
      const adminSession = adminSessionRes.rows[0];
      
      if (!adminSession || adminSession.is_guest) return res.status(401).json({ error: "Unauthorized" });
      
      const adminUserRes = await pool.query("SELECT role FROM users WHERE id = $1", [adminSession.user_id]);
      const adminUser = adminUserRes.rows[0];
      
      if (!adminUser || adminUser.role !== 'admin') return res.status(403).json({ error: "Forbidden" });

      await pool.query("UPDATE sessions SET is_terminated = true WHERE id = $1", [targetSessionId]);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to terminate session" });
    }
  });

  app.get("/api/admin/stats", async (req, res) => {
    const sessionId = req.headers['x-session-id'] as string;
    
    try {
      const sessionRes = await pool.query("SELECT * FROM sessions WHERE id = $1", [sessionId]);
      const session = sessionRes.rows[0];
      
      if (!session || session.is_guest) return res.status(401).json({ error: "Unauthorized" });
      
      const userRes = await pool.query("SELECT role FROM users WHERE id = $1", [session.user_id]);
      const user = userRes.rows[0];
      
      if (!user || user.role !== 'admin') return res.status(403).json({ error: "Forbidden" });

      const usersRes = await pool.query("SELECT id, username, role, images_processed, created_at FROM users");
      const sessionsRes = await pool.query(`
        SELECT s.id, s.is_guest, s.device_type, s.location, s.images_processed, s.is_terminated, s.created_at, s.last_active, u.username 
        FROM sessions s 
        LEFT JOIN users u ON s.user_id = u.id 
        WHERE s.last_active > NOW() - INTERVAL '5 minutes'
        ORDER BY s.last_active DESC
      `);
      const analyticsRes = await pool.query("SELECT * FROM analytics WHERE id = 1");
      const feedbackRes = await pool.query(`
        SELECT f.id, f.message, f.created_at, u.username, s.is_guest
        FROM feedback f
        LEFT JOIN users u ON f.user_id = u.id
        LEFT JOIN sessions s ON f.session_id = s.id
        ORDER BY f.created_at DESC
      `);

      res.json({ 
        users: usersRes.rows, 
        sessions: sessionsRes.rows, 
        analytics: analyticsRes.rows[0],
        feedback: feedbackRes.rows
      });
    } catch (err) {
      console.error("Admin stats error:", err);
      res.status(500).json({ error: "Failed to fetch admin stats" });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is now listening on port ${PORT}`);
    console.log(`Health check available at http://localhost:${PORT}/api/health`);
  });
}

startServer();
