import { z } from "zod";

export const USER_WELCOME_EVENT = "app/user.welcome" as const;
export const TASK_PROCESS_EVENT = "app/task.process" as const;

export const userWelcomeEventDataSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email(),
  name: z.string().trim().default(""),
  locale: z.string().trim().min(1).default("en"),
});

export type UserWelcomeEventData = z.infer<typeof userWelcomeEventDataSchema>;

export const taskProcessEventDataSchema = z.object({
  taskId: z.string().trim().min(1),
  userId: z.string().trim().min(1).optional(),
  message: z.string().trim().optional(),
  timestamp: z.string().trim().optional(),
});

export type TaskProcessEventData = z.infer<typeof taskProcessEventDataSchema>;
