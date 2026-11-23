/**
 * Seeds the database with fake users, DMs, groups and messages.
 *
 *   pnpm db:seed                                  # defaults
 *   pnpm db:seed -- --users 50 --messages 200     # custom sizes
 *   pnpm db:seed -- --no-reset                    # keep existing data
 *
 * Every seeded account uses the password "password123". Log in as `demo` / `demo@chat.local`.
 */
import "dotenv/config";
import { parseArgs } from "node:util";
import { faker } from "@faker-js/faker";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { QUICK_REACTION_EMOJIS } from "@chat/shared";
import { randomInt, sample, sampleSize, uniqBy } from "es-toolkit";
import { PrismaClient } from "../src/generated/prisma/client.js";

const { values: cliOptions } = parseArgs({
  args: process.argv.slice(2),
  options: {
    /** How many fake users to create (plus the demo user). */
    users: { type: "string", default: "25" },
    /** How many group chats to create. */
    groups: { type: "string", default: "6" },
    /** Maximum number of messages per conversation. */
    messages: { type: "string", default: "60", short: "m" },
    /** Faker seed, so the same command always produces the same data. */
    seed: { type: "string", default: "42" },
    "no-reset": { type: "boolean", default: false },
  },
});

const FAKE_USER_COUNT = Number(cliOptions.users);
const GROUP_CHAT_COUNT = Number(cliOptions.groups);
const MAX_MESSAGES_PER_CONVERSATION = Number(cliOptions.messages);
const DEMO_USER_DIRECT_CHAT_COUNT = 8;
const MAX_GROUP_SIZE = 10;
const SHARED_PASSWORD = "password123";
/** Share of seeded messages that get reactions. */
const REACTED_MESSAGE_RATIO = 0.15;
faker.seed(Number(cliOptions.seed));

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

interface SeededConversation {
  id: string;
  memberIds: string[];
}

async function main() {
  if (!cliOptions["no-reset"]) {
    console.log("↺ Clearing existing data");
    await prisma.$transaction([
      prisma.message.deleteMany(),
      prisma.conversationMember.deleteMany(),
      prisma.conversation.deleteMany(),
      prisma.session.deleteMany(),
      prisma.user.deleteMany(),
    ]);
  }

  const passwordHash = await hash(SHARED_PASSWORD);

  const fakeUsers = uniqBy(
    Array.from({ length: FAKE_USER_COUNT }, () => {
      const firstName = faker.person.firstName();
      const lastName = faker.person.lastName();
      const username = faker.internet
        .username({ firstName, lastName })
        .toLowerCase()
        .replace(/[^a-z0-9_.]/g, "")
        .slice(0, 32);
      return {
        email: faker.internet.email({ firstName, lastName }).toLowerCase(),
        username,
        displayName: `${firstName} ${lastName}`,
        avatarUrl: faker.image.avatar(),
        passwordHash,
      };
    }),
    (fakeUser) => fakeUser.username,
  );

  const allUsers = await prisma.user.createManyAndReturn({
    data: [
      {
        email: "demo@chat.local",
        username: "demo",
        displayName: "Demo User",
        avatarUrl: null,
        passwordHash,
      },
      ...fakeUsers,
    ],
    skipDuplicates: true,
  });
  const demoUser = allUsers.find((user) => user.username === "demo");
  if (!demoUser) throw new Error("Failed to create demo user");
  const otherUsers = allUsers.filter((user) => user.id !== demoUser.id);
  console.log(`✔ ${allUsers.length} users`);

  const conversations: SeededConversation[] = [];

  // Direct chats: the demo user with a handful of people, plus some random pairs.
  const userPairs = [
    ...sampleSize(otherUsers, Math.min(DEMO_USER_DIRECT_CHAT_COUNT, otherUsers.length)).map(
      (otherUser) => [demoUser, otherUser] as const,
    ),
    ...Array.from({ length: Math.floor(FAKE_USER_COUNT / 2) }, () => sampleSize(otherUsers, 2)),
  ];
  const createdDirectChatKeys = new Set<string>();

  for (const [firstUser, secondUser] of userPairs) {
    if (!firstUser || !secondUser) continue;
    const directKey = [firstUser.id, secondUser.id].toSorted().join(":");
    if (createdDirectChatKeys.has(directKey)) continue;
    createdDirectChatKeys.add(directKey);

    const directChat = await prisma.conversation.create({
      data: {
        type: "DIRECT",
        directKey,
        members: { create: [{ userId: firstUser.id }, { userId: secondUser.id }] },
      },
    });
    conversations.push({ id: directChat.id, memberIds: [firstUser.id, secondUser.id] });
  }

  for (let groupNumber = 0; groupNumber < GROUP_CHAT_COUNT; groupNumber++) {
    const otherMemberCount = randomInt(2, Math.min(MAX_GROUP_SIZE, otherUsers.length));
    const groupMembers = [demoUser, ...sampleSize(otherUsers, otherMemberCount)];
    const groupChat = await prisma.conversation.create({
      data: {
        type: "GROUP",
        name: faker.helpers.arrayElement([
          `${faker.word.adjective()} ${faker.word.noun()}`,
          `${faker.company.buzzNoun()} team`,
          `${faker.location.city()} crew`,
        ]),
        members: {
          create: groupMembers.map((member) => ({
            userId: member.id,
            role: member.id === demoUser.id ? "OWNER" : "MEMBER",
          })),
        },
      },
    });
    conversations.push({ id: groupChat.id, memberIds: groupMembers.map((member) => member.id) });
  }
  console.log(`✔ ${conversations.length} conversations`);

  let totalMessageCount = 0;
  let totalReactionCount = 0;
  for (const conversation of conversations) {
    const messageCount = randomInt(
      Math.floor(MAX_MESSAGES_PER_CONVERSATION / 3),
      MAX_MESSAGES_PER_CONVERSATION,
    );
    let messageTimestamp = faker.date.recent({ days: 30 }).getTime();

    const messages = Array.from({ length: messageCount }, () => {
      messageTimestamp += randomInt(5_000, 3_600_000); // 5 seconds to 1 hour apart
      return {
        conversationId: conversation.id,
        senderId: sample(conversation.memberIds),
        content: faker.helpers.weightedArrayElement([
          { weight: 5, value: faker.lorem.sentence() },
          { weight: 3, value: faker.lorem.sentences({ min: 1, max: 3 }) },
          { weight: 2, value: faker.hacker.phrase() },
          { weight: 1, value: faker.helpers.arrayElement(["👍", "😂", "lol", "ok!", "🔥🔥"]) },
        ]),
        createdAt: new Date(Math.min(messageTimestamp, Date.now())),
      };
    });

    const createdMessages = await prisma.message.createManyAndReturn({
      data: messages,
      select: { id: true, createdAt: true },
    });
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: messages.at(-1)?.createdAt },
    });
    totalMessageCount += messageCount;

    // Some messages get a few reactions from other members of the conversation.
    const reactions = createdMessages
      .filter(() => Math.random() < REACTED_MESSAGE_RATIO)
      .flatMap((message) =>
        sampleSize(
          conversation.memberIds,
          randomInt(1, Math.min(4, conversation.memberIds.length)),
        ).map((reactingUserId) => ({
          messageId: message.id,
          userId: reactingUserId,
          emoji: sample([...QUICK_REACTION_EMOJIS]),
          createdAt: new Date(message.createdAt.getTime() + randomInt(1_000, 600_000)),
        })),
      );
    await prisma.messageReaction.createMany({ data: reactions, skipDuplicates: true });
    totalReactionCount += reactions.length;
  }
  console.log(`✔ ${totalMessageCount} messages`);
  console.log(`✔ ${totalReactionCount} reactions`);
  console.log(`\nLog in with  demo / ${SHARED_PASSWORD}`);
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
