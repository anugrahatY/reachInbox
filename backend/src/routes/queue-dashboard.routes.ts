
import { Router } from "express";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import { emailQueue } from "../queue/email.queue.js";

const router = Router();
const serverAdapter = new ExpressAdapter();

serverAdapter.setBasePath("/admin/queues");

createBullBoard({
  queues: [new BullMQAdapter(emailQueue)],
  serverAdapter,
});

router.use((req, res, next) => {
  const username = process.env.BULL_BOARD_USER;
  const password = process.env.BULL_BOARD_PASSWORD;

  if (!username || !password) {
    return res.status(503).json({
      success: false,
      message: "Queue dashboard credentials are not configured",
    });
  }

  const authorization = req.headers.authorization;

  if (!authorization?.startsWith("Basic ")) {
    res.setHeader("WWW-Authenticate", 'Basic realm="ReachInbox Queue Dashboard"');
    return res.status(401).send("Authentication required");
  }

  const decoded = Buffer.from(authorization.slice(6), "base64").toString();
  const separator = decoded.indexOf(":");
  const suppliedUser = decoded.slice(0, separator);
  const suppliedPassword = decoded.slice(separator + 1);

  if (separator < 0 || suppliedUser !== username || suppliedPassword !== password) {
    return res.status(401).send("Invalid credentials");
  }

  next();
});

router.use(serverAdapter.getRouter());

export default router;
