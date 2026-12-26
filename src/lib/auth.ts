import { getWordPressApiUrl } from './wordpress';

export interface AuthResponse {
  token: string;
  user_email: string;
  user_nicename: string;
  user_display_name: string;
}

// What the "JWT Authentication for WP REST API" plugin answers when the details don't match an account.
const WRONG_DETAILS = /\b(invalid_username|invalid_email|incorrect_password|invalidcombo)$/;

/** The person's login, or null if the username or password is wrong. Throws if WordPress can't check it. */
export const authenticateWithWordPress = async (username: string, password: string): Promise<AuthResponse | null> => {
  const response = await fetch(getWordPressApiUrl('jwt-auth/v1/token'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ username, password }),
    cache: 'no-store',
  });

  const answer = await response.json().catch(() => null);
  if (response.ok && answer?.token) return answer;
  if (WRONG_DETAILS.test(answer?.code ?? '')) return null;
  throw new Error(`WordPress login answered ${response.status} (${answer?.code ?? 'no code'})`);
};
