# Echochord

A free music player for Android and the web. It plays free, legal music from Audius and Jamendo, plus audio files on your phone. A YouTube tab searches songs (Hindi, English, Punjabi, Haryanvi, Marathi) through the official YouTube Data API and plays them in YouTube's official embedded player.

Features: home, explore by mood, radio stations, search, library with listening stats, liked songs, offline downloads, lyrics where available, queue, sleep timer, lock-screen controls.

This is the app (frontend). The music API lives in the separate `echochord-api` repo.

## Run

    npm install
    cp .env.example .env     # set VITE_API_URL to your API address
    npm run dev

## Build the Android app

Pushing to `main` runs the Android workflow and publishes `echochord.apk` under Releases (tag `latest`). Download it on your phone and install it.

## Config

`VITE_API_URL` is the address of the Echochord API.
