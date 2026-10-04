// Defines the facts about the Go API like the API address and data shapes.
//
// Does not: make any requests. Nothing in this file calls fetch. Requests go
// through apiRequest in api-request.ts.
// Types for new endpoints belong here as they're added. backend/openapi.yaml
// describes the same shapes from the server's side.

import Constants from 'expo-constants';

// Work out where the Go API is.
//
// Expo knows the address this app was loaded from (for a phone that's
// something like "192.168.0.10:8081"). The Go API runs on the same computer
// at port 8080, so we keep the address and swap the port.
//
// On the web version there's no address to read, so we use localhost
// which already means "this computer".
//
// When we deploy the API this whole function becomes the deployed address.
function getApiUrl() {
  const hostUri = Constants.expoConfig?.hostUri;

  if (hostUri) {
    const host = hostUri.split(':')[0];
    return 'http://' + host + ':8080/api';
  }

  return 'http://localhost:8080/api';
}

/** Where the Go API is, ending in `/api`. See getApiUrl for how it's worked out. */
export const API_URL = getApiUrl();

/** Someone's full profile, from `GET /users/me`. Only you see your own home address. */
export type User = {
  id: string;
  firstName: string;
  lastName: string;
  /** Always a charlotte.edu or uncc.edu address, taken from their login. */
  email: string;
  homeAddress: string;
  hasCar: boolean;
};

/**
 * What a new person fills in on the create profile form. The server adds the
 * ID and email from their login.
 */
export type NewProfile = Pick<User, 'firstName' | 'lastName' | 'homeAddress' | 'hasCar'>;

/** What anyone can see about another person (no home address). */
export type PublicUser = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
};

/**
 * Where you stand with someone, from your side:
 * - `none`: nothing between you
 * - `friends`: you're friends
 * - `requested`: you sent them a friend request
 * - `incoming`: they sent you a friend request
 */
export type FriendStatus = 'none' | 'friends' | 'requested' | 'incoming';

/** One result from `GET /users/search`. */
export type SearchResult = PublicUser & { friendStatus: FriendStatus };

/** Your friends and friend requests, from `GET /friends`. Each list is sorted by name. */
export type FriendsList = {
  friends: PublicUser[];
  /** Requests sent to you. */
  incoming: PublicUser[];
  /** Requests you sent. */
  outgoing: PublicUser[];
};

/** A carpool group, from `GET /groups` and the other group endpoints. */
export type Group = {
  id: string;
  name: string;
  /**
   * The member in charge. Only they can add or remove people, give the group
   * to someone else, or delete it. Starts as whoever made the group.
   */
  ownerId: string;
  /** ISO time string. */
  createdAt: string;
  /** Everyone in the group, including the owner, sorted by name. */
  members: PublicUser[];
};

/** One chat message. */
export type Message = {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  /** ISO time string. */
  sentAt: string;
};

/** One row in the Messages tab, from `GET /messages`. */
export type Conversation = {
  otherUser: {
    id: string;
    /** Empty if they've deleted their profile. */
    firstName: string;
    lastName: string;
  };
  /** The newest message between you, sent by either of you. */
  lastMessage: Message;
};
