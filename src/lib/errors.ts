/** An error whose message is written for users and safe to show them. */
export class UserError extends Error {}

/** The message to show a user for any thrown value; anything unexpected is logged and hidden. */
export function toUserMessage(err: unknown): string {
  if (err instanceof UserError) return err.message;
  console.error(err);
  return "Something went wrong.";
}
