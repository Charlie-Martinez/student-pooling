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

/** The live connection's WebSocket address, from {@link API_URL}. See live.tsx. */
export const LIVE_URL = API_URL.replace(/^http/, 'ws') + '/live';

/**
 * Someone's full profile, from `GET /users/me`.
 */
export type User = {
  id: string;
  firstName: string;
  lastName: string;
  /** Always a charlotte.edu or uncc.edu address, taken from their login. */
  email: string;
  homeAddress: string;
  hasCar: boolean;
  /** An optional link to their calendar. Sent back unchanged when editing the profile. */
  googleCalendarSchedule?: string;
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
  hasCar: boolean;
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
  /** When the group rides. Missing until the owner sets it. */
  schedule?: GroupSchedule;
};

/** A day of the week, the way the API saves it. */
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/** One of your campus schedules, from `GET /users/me/preference-sets`. Times look like "08:30". */
export type PreferenceSet = {
  id: string;
  days: Weekday[];
  arriveBy: string;
  arrivalDecks: string[];
  leaveAt: string;
  departureDecks: string[];
};

/** When a group rides, set by the owner (the driver). */
export type GroupSchedule = {
  days: Weekday[];
  arriveBy: string;
  arrivalDeck: string;
  leaveAt: string;
  departureDeck: string;
  /** Driver included. */
  maxMembers: number;
  /** Shows up on Find Ride. */
  listed: boolean;
};

/** One group on Find Ride. You only see how many members there are, not who. */
export type GroupMatch = {
  id: string;
  name: string;
  schedule: GroupSchedule;
  memberCount: number;
  /** The owner has a car. */
  hasDriver: boolean;
  /** The days the group's times fit yours. */
  matchingDays: Weekday[];
  /** The group's decks are ones you picked, on every matching day. */
  decksMatch: boolean;
  /** How far off your times are on matching days, added up. */
  minutesOff: number;
  /** You asked to join and are waiting on the owner. */
  requested: boolean;
  /** Only there with a Google Maps key. */
  detourMinutes?: number;
};

/** What Find Ride gets from `GET /groups/matches`. */
export type FindRideResult = {
  /** `false` if you haven't added a campus schedule yet. */
  hasSchedule: boolean;
  matches: GroupMatch[];
};

/** A spot on the map. Same shape react-native-maps uses. */
export type LatLng = { latitude: number; longitude: number };

/**
 * A group's pickup order, from `GET /groups/{groupId}/route`. Riders only get
 * first names, never addresses.
 */
export type RoutePlan = {
  stops: {
    userId: string;
    firstName: string;
    /** Where they get picked up. Only for the driver. */
    location?: LatLng;
  }[];
  /** How long the whole drive to campus takes. */
  minutes: number;
  /** For drawing the route. Only the driver gets it, since it shows where everyone lives. */
  map?: {
    /** The road to drive, from the driver's home to campus. */
    path: LatLng[];
    /** The driver's home. */
    start: LatLng;
    campus: LatLng;
  };
};

/** One group chat message, from `GET /groups/{groupId}/messages`. */
export type GroupMessage = {
  id: string;
  senderId: string;
  content: string;
  /** ISO time string. */
  sentAt: string;
};

/** `requested` means you offered, `incoming` means they did, and `rider` means they ride in a group you drive. */
export type AddressStatus = 'none' | 'shared' | 'requested' | 'incoming' | 'rider';

/** Who you share addresses with, by user ID, from `GET /address-shares`. */
export type AddressShares = Record<string, { status: AddressStatus; homeAddress?: string }>;

/** One chat message. */
export type Message = {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  /** ISO time string. */
  sentAt: string;
};

/**
 * Something that just happened, sent over the live connection (`GET /live`)
 * to everyone it's about. You get your own messages too.
 */
export type LiveEvent =
  | { type: 'message'; message: Message }
  | { type: 'groupMessage'; groupId: string; message: GroupMessage };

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
