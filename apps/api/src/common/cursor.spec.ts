import { BadRequestException } from '@nestjs/common';
import { decodeCursor, encodeCursor } from './cursor.js';

describe('keyset cursor', () => {
  it('round-trips createdAt and id', () => {
    const value = { createdAt: new Date('2026-01-02T03:04:05.678Z'), id: 'abc-123' };
    expect(decodeCursor(encodeCursor(value))).toEqual(value);
  });

  it('rejects garbage', () => {
    expect(() => decodeCursor('not-a-cursor')).toThrow(BadRequestException);
  });
});
