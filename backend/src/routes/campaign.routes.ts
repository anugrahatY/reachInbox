import { Router, Request, Response } from "express";

import { createCampaignSchema } from "../utils/campaign.validation.js";
import { createCampaign } from "../services/campaign.service.js";

const router = Router();

router.post("/", async (req: Request, res: Response) => {
  try {
    const userId = process.env.DEV_USER_ID;

    if (!userId) {
      return res.status(500).json({
        success: false,
        message: "DEV_USER_ID is not configured",
      });
    }

    const validation = createCampaignSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid campaign request",
        errors: validation.error.flatten(),
      });
    }

    const result = await createCampaign(
      userId,
      validation.data
    );

    return res.status(result.duplicate ? 200 : 201).json({
      success: true,
      message: result.duplicate
        ? "Campaign already exists"
        : "Campaign created successfully",
      data: result,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "USER_NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      if (error.message === "SENDER_NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "Active sender not found for this user",
        });
      }
    }

    console.error("Campaign creation error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create campaign",
    });
  }
});

export default router;