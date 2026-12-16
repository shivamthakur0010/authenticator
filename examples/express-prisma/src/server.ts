import { fileURLToPath } from "node:url";
import { requireAuth, toExpressHandler } from "@yourscope/auth-express";
import express from "express";
import { auth, port } from "./auth.js";

const app = express();
const page = fileURLToPath(new URL("./index.html", import.meta.url));

app.use("/api/auth", toExpressHandler(auth));

app.get("/api/me", requireAuth(auth), async (req, res) => {
  res.json({ user: req.user, sessions: await auth.api.listSessions(req.user!.id) });
});

// One page handles everything, including the links in the emails.
app.get(["/", "/verify-email", "/reset-password"], (_req, res) => {
  // Keeps the token in the URL from leaking to other sites.
  res.set("Referrer-Policy", "no-referrer").sendFile(page);
});

app.listen(port, () => console.log(`Open http://localhost:${port}`));
