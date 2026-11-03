
import { Router, Request, Response } from "express";
import { searchEmails } from "../services/elasticsearch.service.js";

const router = Router();

router.get("/emails", async (req: Request, res: Response) => {
  try {
    const userId = process.env.DEV_USER_ID;

    if (!userId) {
      return res.status(500).json({
        success: false,
        message: "DEV_USER_ID is not configured",
      });
    }

    const query = String(req.query.q ?? "").trim();
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);

    if (!query) {
      return res.status(400).json({
        success: false,
        message: "Search query q is required",
      });
    }

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid pagination parameters",
      });
    }

    const result = await searchEmails(
      userId,
      query,
      page,
      limit
    );

    return res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("Email search failed:", error);

    return res.status(500).json({
      success: false,
      message: "Email search failed",
    });
  }
});

export default router;
