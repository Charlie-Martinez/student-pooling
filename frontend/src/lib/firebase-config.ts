// Our Firebase project's settings, copied from the Firebase console
// (Project settings > Your apps). Used by firebase.ts and firebase.web.ts.
//
// These aren't secret. Firebase's docs say they're safe to put in code,
// because the database rules and our Go server do the protecting.
// Analytics' measurementId is left out on purpose since we don't use Analytics.

/** Settings for our Firebase project. Safe to have in code (see above). */
export const firebaseConfig = {
  apiKey: 'AIzaSyBQS7A75QmB_1g1FbboE8C5y0OqCK5ZJJ4',
  authDomain: 'studentpoolingtest.firebaseapp.com',
  databaseURL: 'https://studentpoolingtest-default-rtdb.firebaseio.com',
  projectId: 'studentpoolingtest',
  storageBucket: 'studentpoolingtest.firebasestorage.app',
  messagingSenderId: '685401802965',
  appId: '1:685401802965:web:ff513ee01c5a969bfbba5c',
};
