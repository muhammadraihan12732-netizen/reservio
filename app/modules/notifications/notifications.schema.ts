import { z } from "zod";
import { TEMPLATE_KEYS } from "./templates";

export const templateSchema = z.object({
  key: z.enum(TEMPLATE_KEYS),
  subject: z.string().trim().min(3).max(200),
  body: z.string().trim().min(5).max(2000),
});
