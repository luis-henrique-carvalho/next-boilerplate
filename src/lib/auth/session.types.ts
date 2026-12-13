export interface SessionUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
}

export interface SessionRecord {
  id: string;
  expiresAt: Date;
}

export interface SessionDTO {
  user: SessionUser;
  session: SessionRecord;
}
