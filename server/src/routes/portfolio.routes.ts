import { Router } from "express";
import {
  downloadPortfolio,
  myPortfolio,
  newShareKey,
  publicPortfolio,
  saveEntry,
  saveProfile,
  saveVisibility,
} from "../controllers/portfolio.controller";
import { requireAuth } from "../middlewares/auth";
import { publicPortfolioLimiter } from "../middlewares/rateLimit";

const router = Router();

router.get("/public/:ref", publicPortfolioLimiter, publicPortfolio);

router.use(requireAuth);
router.get("/mine", myPortfolio);
router.get("/mine/export", downloadPortfolio);
router.patch("/mine/profile", saveProfile);
router.patch("/mine/visibility", saveVisibility);
router.post("/mine/share-key", newShareKey);
router.put("/mine/entries/:kind/:id", saveEntry);

export default router;
