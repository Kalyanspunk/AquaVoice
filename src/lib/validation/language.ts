import { z } from "zod";

export const welcomeLanguageSchema = z.enum(["en", "te"]);
