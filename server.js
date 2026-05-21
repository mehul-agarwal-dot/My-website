require("dotenv").config();

const fs = require("fs/promises");
const path = require("path");
const express = require("express");
const cors = require("cors");
const nodemailer = require("nodemailer");

const app = express();
const rootDir = __dirname;
const port = Number(process.env.PORT) || 8765;
const usersFilePath = path.join(rootDir, "data", "users.json");
const loginActivityFilePath = path.join(rootDir, "data", "login-activity.json");

const classTitleMap = {
  "custom-notes": "Custom Notes",
  customnotes: "Custom Notes"
};

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.use((request, response, next) => {
  const requestPath = decodeURIComponent(request.path || "");

  if (requestPath.startsWith("/Emergent _ Fullstack App_files/")) {
    if (requestPath.endsWith(".js.download")) {
      response.type("application/javascript");
    } else if (requestPath.endsWith("/css2")) {
      response.type("text/css");
    }
  }

  if (
    requestPath === "/custom-notes" ||
    requestPath === "/background/index.html"
  ) {
    response.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    response.setHeader("Pragma", "no-cache");
    response.setHeader("Expires", "0");
  }

  next();
});

app.get("/", (_request, response) => {
  response.sendFile(path.join(rootDir, "background", "index.html"));
});

app.use(express.static(rootDir));

app.get("/emergent", (_request, response) => {
  response.sendFile(path.join(rootDir, "background", "index.html"));
});

app.get("/emergent.html", (request, response) => {
  const query = request.url.includes("?") ? request.url.slice(request.url.indexOf("?")) : "";
  response.redirect(302, "/emergent" + query);
});

app.get("/custom-notes", (request, response) => {
  response.sendFile(path.join(rootDir, "background", "index.html"));
});

app.get("/login.html", (_request, response) => {
  response.redirect(302, "/");
});

async function ensureUsersFile() {
  await fs.mkdir(path.dirname(usersFilePath), { recursive: true });

  try {
    await fs.access(usersFilePath);
  } catch (_error) {
    await fs.writeFile(usersFilePath, "[]", "utf8");
  }
}

async function ensureLoginActivityFile() {
  await fs.mkdir(path.dirname(loginActivityFilePath), { recursive: true });

  try {
    await fs.access(loginActivityFilePath);
  } catch (_error) {
    await fs.writeFile(loginActivityFilePath, "[]", "utf8");
  }
}

async function readUsers() {
  await ensureUsersFile();

  const raw = await fs.readFile(usersFilePath, "utf8");
  const parsed = JSON.parse(raw || "[]");
  return Array.isArray(parsed) ? parsed : [];
}

async function writeUsers(users) {
  await ensureUsersFile();
  await fs.writeFile(usersFilePath, JSON.stringify(users, null, 2), "utf8");
}

async function readLoginActivity() {
  await ensureLoginActivityFile();

  const raw = await fs.readFile(loginActivityFilePath, "utf8");
  const parsed = JSON.parse(raw || "[]");
  return Array.isArray(parsed) ? parsed : [];
}

async function writeLoginActivity(records) {
  await ensureLoginActivityFile();
  await fs.writeFile(loginActivityFilePath, JSON.stringify(records, null, 2), "utf8");
}

function sanitizeUser(user) {
  return {
    username: user.username,
    email: String(user.email).toLowerCase(),
    createdAt: user.createdAt || null
  };
}

function normalizeUserPayload(body) {
  return {
    username: String(body.username || "").trim(),
    email: String(body.email || "").trim().toLowerCase(),
    password: String(body.password || ""),
    confirmPassword: String(body.confirmPassword || "")
  };
}

function validateSignupPayload(payload) {
  if (!payload.username || !payload.email || !payload.password || !payload.confirmPassword) {
    return "Please fill all fields.";
  }

  if (payload.password.length < 6) {
    return "Password must be at least 6 characters.";
  }

  if (payload.password !== payload.confirmPassword) {
    return "Passwords do not match.";
  }

  return "";
}

function validateLoginPayload(payload) {
  if (!payload.username || !payload.email || !payload.password) {
    return "Please fill all fields.";
  }

  return "";
}

function normalizeLoginActivityPayload(body) {
  return {
    username: String(body.username || "").trim(),
    email: String(body.email || "").trim().toLowerCase(),
    source: String(body.source || "login").trim() || "login",
    loginAt: String(body.loginAt || new Date().toISOString()),
    userAgent: String(body.userAgent || "").trim()
  };
}

function validateLoginActivityPayload(payload) {
  if (!payload.username || !payload.email) {
    return "Username and email are required.";
  }

  return "";
}

function readAllowedOrigins() {
  return String(process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function getRequestOrigin(request) {
  return request.headers.origin || "";
}

function getProductLabel(productId) {
  const normalized = String(productId || "").trim();
  return classTitleMap[normalized] || normalized || "Custom Notes";
}

function formatPaymentLabel(payment) {
  if (!payment || typeof payment !== "object") {
    return "Not provided";
  }

  const provider = String(payment.provider || "").trim();
  if (!provider) {
    return "Provided";
  }

  return provider.charAt(0).toUpperCase() + provider.slice(1);
}

function createMailTransport() {
  const host = String(process.env.SMTP_HOST || "").trim();
  const portValue = Number(process.env.SMTP_PORT) || 465;
  const user = String(process.env.SMTP_USER || "").trim();
  const pass = String(process.env.SMTP_PASS || "").trim();
  const secure = String(process.env.SMTP_SECURE || "true").trim().toLowerCase() === "true";

  if (!host || !user || !pass) {
    throw new Error("SMTP is not configured. Add SMTP_HOST, SMTP_USER, and SMTP_PASS.");
  }

  return nodemailer.createTransport({
    host,
    port: portValue,
    secure,
    auth: {
      user,
      pass
    }
  });
}

function requireRecipientEmail() {
  const recipient = String(process.env.CUSTOM_NOTES_TO || process.env.SMTP_USER || "").trim();
  if (!recipient) {
    throw new Error("CUSTOM_NOTES_TO is missing in the environment.");
  }

  return recipient;
}

function normalizeCustomNotesPayload(body) {
  const payment = body && typeof body.payment === "object" ? body.payment : null;

  return {
    customerName: String(body.customerName || "").trim(),
    customerEmail: String(body.customerEmail || "").trim().toLowerCase(),
    productId: String(body.productId || "custom-notes").trim(),
    classId: String(body.classId || "").trim(),
    subject: String(body.subject || "").trim(),
    notesChapter: String(body.notesChapter || "").trim(),
    notesTopic: String(body.notesTopic || "").trim(),
    notesOwnType: String(body.notesOwnType || "").trim(),
    notesFeedback: String(body.notesFeedback || "").trim(),
    payment
  };
}

function validateCustomNotesPayload(payload) {
  if (!payload.customerName) {
    return "Customer name is required.";
  }

  if (!payload.customerEmail) {
    return "Customer email is required.";
  }

  if (!payload.subject) {
    return "Subject is required.";
  }

  if (!payload.notesChapter) {
    return "Chapter is required.";
  }

  if (!payload.notesTopic) {
    return "Topic is required.";
  }

  if (!payload.notesOwnType) {
    return "Own type is required.";
  }

  if (!payload.payment) {
    return "Payment details are required before sending the request.";
  }

  return "";
}

function buildCustomNotesEmail(payload) {
  const productLabel = getProductLabel(payload.productId);
  const paymentLabel = formatPaymentLabel(payload.payment);
  const paymentDetails = payload.payment
    ? Object.entries(payload.payment)
        .filter(([key, value]) => value !== undefined && value !== null && value !== "")
        .map(([key, value]) => `${key}: ${value}`)
        .join("\n")
    : "No payment metadata received.";

  const subjectLine = `[404 Study] Custom Notes Order - ${productLabel} - ${payload.subject}`;

  const text = [
    "A paid custom notes request was submitted.",
    "",
    `Class/Product: ${productLabel}`,
    `Class: ${payload.classId || "Not provided"}`,
    `Subject: ${payload.subject}`,
    `Chapter: ${payload.notesChapter}`,
    `Topic: ${payload.notesTopic}`,
    `Own Type: ${payload.notesOwnType}`,
    `Extra Request: ${payload.notesFeedback || "None"}`,
    "",
    `Customer Name: ${payload.customerName}`,
    `Customer Email: ${payload.customerEmail}`,
    `Payment Provider: ${paymentLabel}`,
    "",
    "Payment Details:",
    paymentDetails
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111; line-height: 1.6;">
      <h2 style="margin-bottom: 12px;">Paid Custom Notes Request</h2>
      <table style="border-collapse: collapse; width: 100%; max-width: 720px;">
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Class/Product</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(productLabel)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Class</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.classId || "Not provided")}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Subject</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.subject)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Chapter</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.notesChapter)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Topic</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.notesTopic)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Own Type</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.notesOwnType)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Extra Request</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.notesFeedback || "None")}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Customer Name</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.customerName)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Customer Email</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.customerEmail)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Payment Provider</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(paymentLabel)}</td></tr>
      </table>
      <h3 style="margin-top: 20px;">Payment Details</h3>
      <pre style="padding: 14px; background: #f7f7f7; border: 1px solid #ddd; white-space: pre-wrap;">${escapeHtml(paymentDetails)}</pre>
    </div>
  `;

  return {
    subject: subjectLine,
    text,
    html
  };
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildForgotPasswordEmail(payload) {
  const subjectLine = "[404 Study] Your password reminder";
  const text = [
    `Hello ${payload.username || "Student"},`,
    "",
    "You requested your password for 404 Study.",
    "",
    `Username: ${payload.username || "Not provided"}`,
    `Email: ${payload.email}`,
    `Password: ${payload.password}`,
    "",
    "If you did not request this, please ignore this email."
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111; line-height: 1.6;">
      <h2 style="margin-bottom: 12px;">Password Reminder</h2>
      <p>Hello ${escapeHtml(payload.username || "Student")},</p>
      <p>You requested your password for 404 Study.</p>
      <table style="border-collapse: collapse; width: 100%; max-width: 640px;">
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Username</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.username || "Not provided")}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Email</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.email)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #ddd;"><strong>Password</strong></td><td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(payload.password)}</td></tr>
      </table>
      <p style="margin-top: 16px;">If you did not request this, please ignore this email.</p>
    </div>
  `;

  return {
    subject: subjectLine,
    text,
    html
  };
}

function buildFeedbackEmail(payload) {
  const moodMap = {
    bad: "Bad",
    good: "Good",
    amazing: "Amazing"
  };

  const moodLabel = moodMap[String(payload.mood || "").trim().toLowerCase()] || "Not provided";
  const subjectLine = `[404 Study] New Website Feedback - ${moodLabel}`;
  const text = [
    "A new website feedback message was submitted.",
    "",
    `Review: ${moodLabel}`,
    `User Name: ${payload.username || "Not provided"}`,
    `User Email: ${payload.email || "Not provided"}`,
    "",
    "Message:",
    payload.message || "No message provided."
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #111; line-height: 1.6;">
      <h2>Website Feedback</h2>
      <p><strong>Review:</strong> ${escapeHtml(moodLabel)}</p>
      <p><strong>User Name:</strong> ${escapeHtml(payload.username || "Not provided")}</p>
      <p><strong>User Email:</strong> ${escapeHtml(payload.email || "Not provided")}</p>
      <p><strong>Message:</strong></p>
      <div style="padding: 14px; background: #f7f7f7; border: 1px solid #ddd; border-radius: 8px; white-space: pre-wrap;">${escapeHtml(payload.message || "No message provided.")}</div>
    </div>
  `;

  return {
    subject: subjectLine,
    text,
    html
  };
}

app.get("/api/health", (_request, response) => {
  response.json({ ok: true });
});

app.post("/api/signup", async (request, response) => {
  try {
    const payload = normalizeUserPayload(request.body || {});
    const validationError = validateSignupPayload(payload);

    if (validationError) {
      return response.status(400).json({ error: validationError });
    }

    const users = await readUsers();
    const userExists = users.find((user) => {
      return String(user.email).toLowerCase() === payload.email || user.username === payload.username;
    });

    if (userExists) {
      return response.status(409).json({
        error: "Account already exists with this email or username."
      });
    }

    const newUser = {
      username: payload.username,
      email: payload.email,
      password: payload.password,
      createdAt: new Date().toISOString()
    };

    users.push(newUser);
    await writeUsers(users);

    response.status(201).json({
      ok: true,
      user: sanitizeUser(newUser)
    });
  } catch (error) {
    console.error("Signup failed:", error);
    response.status(500).json({
      error: "Unable to create account right now."
    });
  }
});

app.post("/api/login", async (request, response) => {
  try {
    const payload = normalizeUserPayload(request.body || {});
    const validationError = validateLoginPayload(payload);

    if (validationError) {
      return response.status(400).json({ error: validationError });
    }

    const users = await readUsers();
    const validUser = users.find((user) => {
      return (
        user.username === payload.username &&
        String(user.email).toLowerCase() === payload.email &&
        user.password === payload.password
      );
    });

    if (!validUser) {
      return response.status(401).json({
        error: "Invalid username, email, or password."
      });
    }

    response.json({
      ok: true,
      user: sanitizeUser(validUser)
    });
  } catch (error) {
    console.error("Login failed:", error);
    response.status(500).json({
      error: "Unable to log in right now."
    });
  }
});

app.get("/api/login-activity", async (_request, response) => {
  try {
    const records = await readLoginActivity();

    response.json({
      ok: true,
      records
    });
  } catch (error) {
    console.error("Unable to read login activity:", error);
    response.status(500).json({
      error: "Unable to load login activity right now."
    });
  }
});

app.post("/api/login-activity", async (request, response) => {
  try {
    const payload = normalizeLoginActivityPayload(request.body || {});
    const validationError = validateLoginActivityPayload(payload);

    if (validationError) {
      return response.status(400).json({ error: validationError });
    }

    const records = await readLoginActivity();
    const nextRecords = [
      {
        username: payload.username,
        email: payload.email,
        source: payload.source,
        loginAt: payload.loginAt,
        userAgent: payload.userAgent
      },
      ...records
    ].slice(0, 200);

    await writeLoginActivity(nextRecords);

    response.status(201).json({
      ok: true
    });
  } catch (error) {
    console.error("Unable to save login activity:", error);
    response.status(500).json({
      error: "Unable to save login activity right now."
    });
  }
});

app.delete("/api/login-activity", async (_request, response) => {
  try {
    await writeLoginActivity([]);

    response.json({
      ok: true
    });
  } catch (error) {
    console.error("Unable to clear login activity:", error);
    response.status(500).json({
      error: "Unable to clear login activity right now."
    });
  }
});

app.post("/api/custom-notes", async (request, response) => {
  try {
    const allowedOrigins = readAllowedOrigins();
    const requestOrigin = getRequestOrigin(request);

    if (allowedOrigins.length && requestOrigin && !allowedOrigins.includes(requestOrigin)) {
      return response.status(403).json({ error: "Origin not allowed." });
    }

    const payload = normalizeCustomNotesPayload(request.body || {});
    const validationError = validateCustomNotesPayload(payload);

    if (validationError) {
      return response.status(400).json({ error: validationError });
    }

    const recipient = requireRecipientEmail();
    const transporter = createMailTransport();
    const message = buildCustomNotesEmail(payload);

    await transporter.sendMail({
      from: process.env.SMTP_USER,
      to: recipient,
      replyTo: payload.customerEmail,
      subject: message.subject,
      text: message.text,
      html: message.html
    });

    response.json({
      ok: true,
      message: "Custom notes request emailed successfully."
    });
  } catch (error) {
    console.error("Custom notes email failed:", error);
    response.status(500).json({
      error: error && error.message ? error.message : "Unable to send custom notes email."
    });
  }
});

app.post("/api/forgot-password-email", async (request, response) => {
  try {
    const email = String(request.body && request.body.email || "").trim().toLowerCase();

    if (!email) {
      return response.status(400).json({ error: "Email is required." });
    }

    const users = await readUsers();
    const user = users.find((entry) => String(entry.email).toLowerCase() === email);

    if (!user) {
      return response.status(404).json({ error: "Email not found." });
    }

    const transporter = createMailTransport();
    const message = buildForgotPasswordEmail({
      email: String(user.email).toLowerCase(),
      username: user.username,
      password: user.password
    });

    await transporter.sendMail({
      from: process.env.SMTP_USER,
      to: String(user.email).toLowerCase(),
      subject: message.subject,
      text: message.text,
      html: message.html
    });

    response.json({
      ok: true,
      message: "Password email sent successfully."
    });
  } catch (error) {
    console.error("Forgot password email failed:", error);
    response.status(500).json({
      error: error && error.message ? error.message : "Unable to send password email."
    });
  }
});

app.post("/api/feedback", async (request, response) => {
  try {
    const payload = {
      mood: String(request.body && request.body.mood || "").trim().toLowerCase(),
      message: String(request.body && request.body.message || "").trim(),
      username: String(request.body && request.body.username || "").trim(),
      email: String(request.body && request.body.email || "").trim().toLowerCase()
    };

    if (!["bad", "good", "amazing"].includes(payload.mood)) {
      return response.status(400).json({ error: "Please select a valid review." });
    }

    if (!payload.message) {
      return response.status(400).json({ error: "Please write your feedback." });
    }

    const recipient = requireRecipientEmail();
    const transporter = createMailTransport();
    const message = buildFeedbackEmail(payload);

    await transporter.sendMail({
      from: process.env.SMTP_USER,
      to: recipient,
      replyTo: payload.email || undefined,
      subject: message.subject,
      text: message.text,
      html: message.html
    });

    response.json({
      ok: true,
      message: "Feedback sent successfully."
    });
  } catch (error) {
    console.error("Feedback email failed:", error);
    response.status(500).json({
      error: error && error.message ? error.message : "Unable to send feedback right now."
    });
  }
});

app.get("*", (request, response) => {
  const requestedPath = path.join(rootDir, request.path);
  if (requestedPath.startsWith(rootDir)) {
    response.sendFile(path.join(rootDir, "index.html"));
    return;
  }

  response.status(404).end();
});

app.listen(port, () => {
  console.log(`404 Study server running at http://localhost:${port}`);
});
