import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

/**
 * Argon2id (OWASP's first recommendation). @node-rs/argon2 ships prebuilt binaries,
 * so no node-gyp toolchain is needed (unlike `bcrypt`) and there is no 72-byte input limit.
 */
@Injectable()
export class PasswordService {
  private readonly options = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

  /** Used to keep login timing constant when the user does not exist. */
  private dummyHash?: Promise<string>;

  hash(plain: string): Promise<string> {
    return hash(plain, this.options);
  }

  async verify(hashed: string | undefined, plain: string): Promise<boolean> {
    if (!hashed) {
      this.dummyHash ??= this.hash('dummy-password-for-timing');
      await verify(await this.dummyHash, plain).catch(() => false);
      return false;
    }
    return verify(hashed, plain).catch(() => false);
  }
}
