// Defines the facts about the Go API like the API address and data shapes.
//
// Does not: make any requests. Nothing in this file calls fetch. Requests go
// through apiRequest in api-request.ts.
// Types for other endpoints (like Group) belong here as they're added.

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

export const API_URL = getApiUrl();

// User shape which matches Go API.
export type User = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  homeAddress: string;
  hasCar: boolean;
};

// What a new person fills in on the create profile form. The server adds the
// ID and email from their login.
export type NewProfile = Pick<User, 'firstName' | 'lastName' | 'homeAddress' | 'hasCar'>;

// What anyone can see about another person (no home address).
export type PublicUser = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
};

// Where you stand with someone, from your side:
//   none       nothing between you
//   friends    you're friends
//   requested  you sent them a friend request
//   incoming   they sent you a friend request
export type FriendStatus = 'none' | 'friends' | 'requested' | 'incoming';

// One result from GET /users/search.
export type SearchResult = PublicUser & { friendStatus: FriendStatus };

// From GET /friends.
export type FriendsList = {
  friends: PublicUser[];
  incoming: PublicUser[]; // requests sent to you
  outgoing: PublicUser[]; // requests you sent
};

// A carpool group, from GET /groups. ownerId is whoever made it, and only
// they can add people.
export type Group = {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;
  members: PublicUser[];
};

// Message shape which matches Go API. sentAt is an ISO time string.
export type Message = {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  sentAt: string;
};

// One row in the Messages tab, from GET /messages.
export type Conversation = {
  otherUser: {
    id: string;
    firstName: string;
    lastName: string;
  };
  lastMessage: Message;
};
