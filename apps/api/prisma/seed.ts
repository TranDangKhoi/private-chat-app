/**
 * Seeds the database with fake users, DMs, groups and messages.
 *
 *   pnpm db:seed                                  # defaults
 *   pnpm db:seed -- --users 50 --messages 200     # custom sizes
 *   pnpm db:seed -- --no-reset                    # keep existing data
 *
 * Every seeded account uses the password "password123". Log in as `demo` / `demo@chat.local`.
 */
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { faker } from '@faker-js/faker';
import { hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { randomInt, sample, sampleSize, uniqBy } from 'es-toolkit';
import { PrismaClient } from '../src/generated/prisma/client.js';

const { values: args } = parseArgs({
  args: process.argv.slice(2),
  options: {
    users: { type: 'string', default: '25' },
    groups: { type: 'string', default: '6' },
    messages: { type: 'string', default: '60', short: 'm' },
    seed: { type: 'string', default: '42' },
    'no-reset': { type: 'boolean', default: false },
  },
});

const USERS = Number(args.users);
const GROUPS = Number(args.groups);
const MESSAGES = Number(args.messages);
faker.seed(Number(args.seed));

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  if (!args['no-reset']) {
    console.log('↺ Clearing existing data');
    await prisma.$transaction([
      prisma.message.deleteMany(),
      prisma.conversationMember.deleteMany(),
      prisma.conversation.deleteMany(),
      prisma.session.deleteMany(),
      prisma.user.deleteMany(),
    ]);
  }

  const passwordHash = await hash('password123');

  const fakeUsers = uniqBy(
    Array.from({ length: USERS }, () => {
      const firstName = faker.person.firstName();
      const lastName = faker.person.lastName();
      const username = faker.internet
        .username({ firstName, lastName })
        .toLowerCase()
        .replace(/[^a-z0-9_.]/g, '')
        .slice(0, 32);
      return {
        email: faker.internet.email({ firstName, lastName }).toLowerCase(),
        username,
        displayName: `${firstName} ${lastName}`,
        avatarUrl: faker.image.avatar(),
        passwordHash,
      };
    }),
    (u) => u.username,
  );

  const users = await prisma.user.createManyAndReturn({
    data: [
      {
        email: 'demo@chat.local',
        username: 'demo',
        displayName: 'Demo User',
        avatarUrl: null,
        passwordHash,
      },
      ...fakeUsers,
    ],
    skipDuplicates: true,
  });
  const demo = users.find((u) => u.username === 'demo');
  if (!demo) throw new Error('Failed to create demo user');
  const others = users.filter((u) => u.id !== demo.id);
  console.log(`✔ ${users.length} users`);

  // Direct chats: demo <-> a handful of people, plus some random pairs.
  const pairs = [
    ...sampleSize(others, Math.min(8, others.length)).map((u) => [demo, u] as const),
    ...Array.from({ length: Math.floor(USERS / 2) }, () => sampleSize(others, 2)),
  ];
  const directKeys = new Set<string>();
  const conversations: { id: string; memberIds: string[] }[] = [];

  for (const [a, b] of pairs) {
    if (!a || !b) continue;
    const directKey = [a.id, b.id].toSorted().join(':');
    if (directKeys.has(directKey)) continue;
    directKeys.add(directKey);
    const c = await prisma.conversation.create({
      data: {
        type: 'DIRECT',
        directKey,
        members: { create: [{ userId: a.id }, { userId: b.id }] },
      },
    });
    conversations.push({ id: c.id, memberIds: [a.id, b.id] });
  }

  for (let i = 0; i < GROUPS; i++) {
    const members = [demo, ...sampleSize(others, randomInt(2, Math.min(10, others.length)))];
    const c = await prisma.conversation.create({
      data: {
        type: 'GROUP',
        name: faker.helpers.arrayElement([
          `${faker.word.adjective()} ${faker.word.noun()}`,
          `${faker.company.buzzNoun()} team`,
          `${faker.location.city()} crew`,
        ]),
        members: {
          create: members.map((m, idx) => ({ userId: m.id, role: idx === 0 ? 'OWNER' : 'MEMBER' })),
        },
      },
    });
    conversations.push({ id: c.id, memberIds: members.map((m) => m.id) });
  }
  console.log(`✔ ${conversations.length} conversations`);

  let total = 0;
  for (const conv of conversations) {
    const count = randomInt(Math.floor(MESSAGES / 3), MESSAGES);
    let at = faker.date.recent({ days: 30 }).getTime();
    const data = Array.from({ length: count }, () => {
      at += randomInt(5_000, 3_600_000);
      return {
        conversationId: conv.id,
        senderId: sample(conv.memberIds),
        content: faker.helpers.weightedArrayElement([
          { weight: 5, value: faker.lorem.sentence() },
          { weight: 3, value: faker.lorem.sentences({ min: 1, max: 3 }) },
          { weight: 2, value: faker.hacker.phrase() },
          { weight: 1, value: faker.helpers.arrayElement(['👍', '😂', 'lol', 'ok!', '🔥🔥']) },
        ]),
        createdAt: new Date(Math.min(at, Date.now())),
      };
    });
    await prisma.message.createMany({ data });
    const lastAt = data.at(-1)?.createdAt;
    await prisma.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: lastAt } });
    total += count;
  }
  console.log(`✔ ${total} messages`);
  console.log('\nLog in with  demo / password123');
}

try {
  await main();
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
