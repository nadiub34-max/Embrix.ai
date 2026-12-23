import fs from 'fs';
import path from 'path';
import type { ChatMessage } from '../src/types/ai.ts';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  bio: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredConversation {
  id: string;
  userId: string;
  title: string;
  saved: boolean;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

interface DatabaseSchema {
  users: StoredUser[];
  conversations: StoredConversation[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'zyntriq-db.json');

let writeQueue: Promise<void> = Promise.resolve();

function ensureStorage(): DatabaseSchema {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial: DatabaseSchema = { users: [], conversations: [] };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
    };
  } catch {
    return { users: [], conversations: [] };
  }
}

async function mutateDb<T>(mutator: (db: DatabaseSchema) => T): Promise<T> {
  const run = writeQueue
    .catch(() => undefined)
    .then(() => {
      const db = ensureStorage();
      const result = mutator(db);
      const tmpPath = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
      try {
        fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
        fs.renameSync(tmpPath, DB_FILE);
      } catch (err) {
        try {
          if (fs.existsSync(tmpPath)) {
            fs.unlinkSync(tmpPath);
          }
        } catch {
          // ignore cleanup failure
        }
        throw err;
      }
      return result;
    });

  writeQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export function findUserByEmail(email: string): StoredUser | undefined {
  const normalized = email.trim().toLowerCase();
  const db = ensureStorage();
  return db.users.find((u) => u.email.toLowerCase() === normalized);
}

export function findUserById(id: string): StoredUser | undefined {
  const db = ensureStorage();
  return db.users.find((u) => u.id === id);
}

export async function createUser(user: StoredUser): Promise<StoredUser> {
  return mutateDb((db) => {
    if (db.users.some((u) => u.email.toLowerCase() === user.email.toLowerCase())) {
      throw new Error('EMAIL_EXISTS');
    }
    db.users.push(user);
    return user;
  });
}

export async function updateUser(
  userId: string,
  updates: Partial<Pick<StoredUser, 'name' | 'bio' | 'passwordHash' | 'passwordSalt' | 'updatedAt'>>
): Promise<StoredUser | null> {
  return mutateDb((db) => {
    const idx = db.users.findIndex((u) => u.id === userId);
    if (idx === -1) return null;
    db.users[idx] = { ...db.users[idx], ...updates };
    return db.users[idx];
  });
}

export function listUserConversations(userId: string): StoredConversation[] {
  const db = ensureStorage();
  return db.conversations
    .filter((c) => c.userId === userId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function upsertConversationForUser(
  conversation: StoredConversation
): Promise<StoredConversation> {
  return mutateDb((db) => {
    const idx = db.conversations.findIndex(
      (c) => c.id === conversation.id && c.userId === conversation.userId
    );
    if (idx >= 0) {
      db.conversations[idx] = conversation;
    } else {
      db.conversations.unshift(conversation);
    }
    return conversation;
  });
}

export async function updateConversationForUser(
  id: string,
  userId: string,
  updates: Partial<Pick<StoredConversation, 'title' | 'saved' | 'messages' | 'updatedAt'>>
): Promise<StoredConversation | null> {
  return mutateDb((db) => {
    const idx = db.conversations.findIndex((c) => c.id === id && c.userId === userId);
    if (idx === -1) return null;
    db.conversations[idx] = { ...db.conversations[idx], ...updates };
    return db.conversations[idx];
  });
}

export async function deleteConversationForUser(id: string, userId: string): Promise<boolean> {
  return mutateDb((db) => {
    const before = db.conversations.length;
    db.conversations = db.conversations.filter((c) => !(c.id === id && c.userId === userId));
    return db.conversations.length < before;
  });
}
