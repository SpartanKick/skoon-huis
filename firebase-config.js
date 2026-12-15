// Settings from Firebase console > Project settings > Your apps > Web app.
// These values are not secrets. They only identify your project; the Firestore rules decide what is allowed.
window.SKOON_FIREBASE = {
  apiKey: "AIzaSyB_tCxnror0x-JplWG9yJXHVuzAQcwzRU8",
  authDomain: "skoon-huis.firebaseapp.com",
  projectId: "skoon-huis",
  storageBucket: "skoon-huis.firebasestorage.app",
  messagingSenderId: "462660143289",
  appId: "1:462660143289:web:9b4300b93a8fdf8c897368"
};

// The one shared household account (Firebase console > Authentication > Users).
// Everyone signs in with its password. The Firestore rules only let this account in.
window.SKOON_HOUSEHOLD_EMAIL = "household@skoon-huis.firebaseapp.com";
