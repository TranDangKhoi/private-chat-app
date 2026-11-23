import { Injectable } from "@nestjs/common";
import { hash, verify } from "@node-rs/argon2";

/**
 * Argon2id (OWASP's first recommendation). @node-rs/argon2 ships prebuilt binaries,
 * so no node-gyp toolchain is needed (unlike `bcrypt`) and there is no 72-byte input limit.
 */
@Injectable()
export class PasswordService {
  /** OWASP-recommended minimum: 19 MiB memory, 2 iterations, 1 thread. */
  private readonly argon2Options = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

  /** Verified against when the user does not exist, so both paths take the same time. */
  private timingSafetyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return hash(password, this.argon2Options);
  }

  async verify(passwordHash: string | undefined, password: string): Promise<boolean> {
    if (!passwordHash) {
      this.timingSafetyHash ??= this.hash("timing-safety-password");
      await verify(await this.timingSafetyHash, password).catch(() => false);
      return false;
    }
    return verify(passwordHash, password).catch(() => false);
  }
}
