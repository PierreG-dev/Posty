import { describe, it, expect } from "vitest";

process.env.SESSION_SECRET = "x".repeat(48);
process.env.AUTH_PASSWORD_HASH = Buffer.from("stub", "utf8").toString("base64");
process.env.ENCRYPTION_KEY = Buffer.alloc(32).toString("base64");
process.env.MONGODB_URI = "mongodb://localhost:27017";

describe("mail-log — B13 variantes de Message-ID", () => {
  it("chevrons ajoutés/retirés pour matcher le format nodemailer", async () => {
    const { messageIdVariants } = await import("@/modules/mailing/repositories/mail-log-repo");
    expect(messageIdVariants(["abc@x"]).sort()).toEqual(["<abc@x>", "abc@x"]);
    expect(messageIdVariants(["<abc@x>"]).sort()).toEqual(["<abc@x>", "abc@x"]);
    expect(messageIdVariants([" "])).toEqual([]);
  });
});
