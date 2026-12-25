# riri-xmas

A Christmas page for Riri. She holds a button and a flame tree blooms, six baubles open, then the star spells her name.

## Change the words
All the text is in `index.html`: the six gifts are `gift1` to `gift6`, the letter is `letter`. No build needed.
The name the lights spell is `data-name` on the `<body>` tag. Photos are in `photos/` (4:5 portrait).

## Change the tree or the music
Edit `src/main.js`, then run `npm install` and `npm run build` to regenerate `app.js`.

## Run it
Any static server works, for example `python3 -m http.server`.

The music is "Silent Night" (1818), played live by the page. Fonts: Caprasimo and Alegreya Sans (SIL OFL). 3D: three.js (MIT).
