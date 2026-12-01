# Web UI

`frontend/`: a Next.js static export in plain JavaScript and CSS Modules, served by the Worker
([Architecture → Static export](./00_architecture.md#static-export)). The `frontend-ui` skill
has the coding rules (widths, tap targets, screen states, RTL, strings); this page keeps the
decisions behind the screens and the traps. Every action takes one or two taps, and buttons
carry words (icons only beside text).

## Data layer

`lib/api.js` is the only code that talks to the backend: one function per endpoint, all
same-origin (`/api/...`), so the session cookie goes along with no setup and there is no API
base URL. A failure throws `ApiError` with the backend's code (`network` when unreachable).

- **Guest mode** (`setGuestMode`): the tag and recipe functions use a fresh in-memory store
  instead. They trim and drop blank lines like the backend and make some of its checks with
  the same codes (`name_required`, `tag_exists`, `not_found`), but no length limits. Imports
  and AI tools throw `import_needs_login`, a picture `picture_needs_login` and a Browse copy
  `copy_needs_login`, without calling the backend. Browse itself goes to the backend for a
  guest too ([Login → Guests](./03_auth.md#guests)).
- `setLoggedOutHandler` is called on `not_logged_in`, which brings back the login screen
  ([Login flow](./03_auth.md#login-flow-in-the-frontend)).

## Screens and their rules

What each screen shows is in its component; these are the decisions behind them.

- **Home**: filter by tag (no nesting, no "new tag" or "delete tag": tags are added and
  removed on a recipe's page), Favorites, Search and sort. Search and sort run **in the
  browser** on the loaded recipes; search matches name, ingredients (both languages), author
  and tag names, every typed word. The sort choice isn't remembered. Calories, protein and
  the author show only on a recipe's own page, never on cards.
- **Add recipe** is a popup, not a route: one link field (it never asks which site), "Write
  it manually", "Choose photos" (an `accept="image/*"` input with no `capture`, so a
  phone offers gallery, camera and files), and "Take a photo", which opens the camera at
  once (`capture`) for one picture. That button shows only on touch screens, since a
  computer ignores `capture` and it would be a second file chooser. A guest gets the same popup with the link and the
  photos turned off and a line saying why; only "Write it manually" works. There is
  no model choice. While photos upload every button is disabled, so a double tap can't send
  them twice; the input is cleared after each pick so the same photos can be read again.
- **Import cards** sit on top of every tag view and aren't filtered by search. "Recipe ready"
  has its own card because a sorted list may not show the new recipe on top. `useImports`
  polls only while something runs and the page is visible.
- **Recipe view**: its "Source" is the link (opens in a new tab), "From a photo" or "Added
  manually". The link is filled only by an import and is never editable. Tags are changed right here, every tap saving at once, never in the edit
  form. The AI tools box (turned off for a guest, with a line saying why) shows every tool as a tile, so nothing has to
  be discovered; tools read the text the page shows and save at once, asking first when they
  would overwrite text or numbers. "Scan the link again" asks first (it replaces edits) and
  holds the only model choice, "Use the best model", ticked while `models.bestAvailable`.
  Calories and protein carry a note that AI calculated them.
  "Multiply the amounts" (½×–3×) waits as a small button under the ingredients, since it is
  rarely used; once a factor is picked, a badge by the heading says the list is multiplied.
  It works for everyone including guests and is never saved. It is code (`lib/scale.js`),
  not a model: instant, free and the same every time, and a wrong line is easy to spot.
  Only lines with an amount change ("salt to taste" stays); the steps keep the recipe's own
  amounts. An amount only in words it can't rewrite ("מיץ מלימון אחד") gets "(×2)" added.
  "Cooking mode" is one big button under the instructions, for everyone including guests,
  off on every visit and never saved; leaving the page ends it. While on, the screen stays on
  (`lib/wakeLock.js`, asked again each time the page comes back into view, since the browser
  drops the lock when it is hidden; where the browser lacks it or refuses, the screen sleeps
  as usual and the rest still works), each ingredient and step is a button that crosses it
  off, and each step shows its ingredients. Crossed-off lines are kept by their place in the
  list while on the page, so turning cooking mode off and on again by mistake loses nothing.
  The ingredients in each step used to be their own toggle; they were folded into cooking
  mode, the one time they are needed. They are the ingredient lines whose names appear in
  the step, as multiplied above, while the step's own text stays as written. Also code (`lib/stepIngredients.js`): words are matched without Hebrew prefixes
  (ו, ה, ב, ל, מ, כ) and plural or feminine endings, and when one line's match is part of
  another's ("milk" in "coconut milk"), only the longer one shows. A line with no amount
  whose every word the step already says ("מלח" in "הקמח והמלח") isn't shown, since it would
  only repeat the step; "salt to taste" still shows.
- **Edit** writes one language at a time, the app's current one; the other is kept as is.
  The author and the calories and protein are the same in both languages. Public/private and
  the picture only change the form until Save. A guest's picture button is turned off, since
  a picture is kept in the database. No AI tools here, so it stays a plain form.
- **Browse** (`/browse`, for a guest too): two big tabs switch between "My recipes" and
  "From others". It loads by itself as the user scrolls (`IntersectionObserver`), with a
  "Show more" button too. While a search matches few, more pages keep loading until enough
  match. "Save a copy" saves at once, with no question: a copy is easy to delete. A recipe
  already saved (`savedId`) shows "Saved" with a link to the copy, and a quiet "Save another
  copy". A guest's is turned off, with a line saying it needs a login.
- **My account** is a popup from the name in the header. No old password and no typing the
  new one twice (the owner's choice); it asks before saving. The admin also sees "Log in as
  another user" ([Login → Admin](./03_auth.md#admin-login-as-a-user)); everyone else sees
  "Delete my account" at the very bottom ([Login → Deleting](./03_auth.md#deleting-an-account)).
  Above it, for everyone, a quiet "Download all my recipes" ([Saving as a file](#saving-recipes-as-a-file)),
  under "Log out all other devices".
- **Recently deleted** is a popup from a quiet button at the end of Home, shown only while
  there is something to restore. A guest has no bin: their delete is final, and the
  confirmation says so.

## Sharing a recipe

A **Share** button beside Edit on a logged-in user's recipes. It asks one question, each
choice saying who it is for: **a link** (for someone who uses the app) or **the full
recipe** as text (for anyone). A **private** recipe offers only the text (the owner's
choice: text doesn't need Browse), with a line saying a link needs a public recipe rather
than a button that can't work.

- The link is `/browse?q=<the name shown>`: Browse opens with that search filled in, and
  its search keeps loading pages until the recipe shows. There is no new route or endpoint,
  and no token: a public recipe is already visible to every user through Browse.
- The text is the version shown (name, ingredients, numbered steps, then the author and
  source link when known), with its headings in the text's own language, not the app's.
- On a touch screen it opens the phone's share sheet; on a computer it copies, since a
  desktop share dialog is rarely where people send things from. The sheet opens straight
  from the tap on a choice, since browsers allow it only right after a tap. A copy turns the
  button into "Copied ✓" for a moment, right where the user is looking. When copying fails,
  the link or text shows in a selected field to copy by hand.
- The search box starts open but **not focused**, so a phone's keyboard doesn't cover the
  recipe. Browse searches both languages, so the receiver's language doesn't matter.
- Logged out, the login screen comes first, then Browse with the search; a guest sees it
  too.

## Saving recipes as a file

For keeping recipes outside the app (a backup, someone with no app, printing): one **HTML
file** that opens in any phone's or computer's browser, built in the browser by
`lib/exportFile.js` from data the app already loads, with **no endpoint of its own**. Rarely
used, so it stays off the main screens: one recipe from a quiet "Save as a file" under the
Share choices, all of them from near the bottom of "My account", above "Delete my account"
(sorted by name, with a table of contents).

- Self-contained, so it opens offline and years later: inline CSS, pictures as data URIs,
  no script. Each language's text carries its own `lang`/`dir`, so Hebrew is right to left
  whatever the file's language; headings are in the text's own language, the details
  (author, source, tags, calories and protein) once, in the app's.
- Both languages when written, the app's first. Print starts each recipe on a new page.
- **Everything from the recipe is escaped** (`escapeHtml`): names, lines, author and tags are
  user and model input. A source becomes a link only when it is `http(s)`, and a picture is
  embedded only with a JPEG, PNG, WebP or GIF type (no SVG, which can run script).
- A picture that fails to load is left out and the file is still made. One recipe gets its
  full picture; "all" gets the thumbs, so hundreds of recipes stay light enough for a phone.
- Not for guests (the owner's choice): they have neither Share nor "My account".
- Text sharing builds plain text with `recipeText` in `lib/share.js`; the file builds its own
  markup, since the two have nothing in common past the field order.

## Share to the app

The installed app is in Android's Share menu (`share_target` in `app/manifest.js`). Sharing a
post, a web page, or 1 to 7 photos opens `/share`, which imports **at once, with no
question**, then closes the app so Android returns to the app the user shared from.

- The share is a multipart POST (only a POST carries files), which a static page can't read,
  so `public/sw.js` receives it: a link opens `/share` with the shared text in the query;
  photos wait in the `shared-photos` cache and open `/share?photos=<count>`, where
  `takeSharedPhotos()` reads and deletes them.
- `findSharedLink()` takes the first link from the text (Android puts it in `text`, often
  with words around it). The page then clears its query (`replaceState`), so reopening it
  never imports twice.
- Photos go through the same `importPhotos()` as "Choose photos", and the page waits until
  the photos and the recipe's picture are sent, since closing the app would stop the picture.
- `window.close()` works only while `/share` is the window's only history entry (the
  browser's rule), which is how a share opens a closed app. Every outcome also offers to go
  back and to open the recipes (`router.replace`, so Back never lands on `/share`). A failure
  never closes by itself.
- Logged out: the login screen first, then the import goes on (shared photos wait in the
  cache). A guest is told to log in.
- Only Chromium browsers on Android, once the site is installed; nothing on iPhone. An app
  installed before a manifest change picks it up when Chrome refreshes the manifest (about
  daily), or at once after reinstalling.

## PWA

`app/manifest.js` and `public/sw.js` (registered in production only) make the site
installable. The service worker caches no pages; it only receives shares. Needs HTTPS.

## UX rules

- A failed load shows its reason and "Try again"; a failed form stays filled in with the
  message under it. The favorite heart changes at once and changes back with a message if
  saving failed.
- **Confirm with `components/ConfirmDialog`**, never `window.confirm()`: some browsers and
  in-app views block it and it silently returns false.
- **Swipe back**: wherever a Back link shows (`components/BackLink`), a quick sideways swipe
  does the same (`lib/swipe.js`). It is ignored when it starts in a field, a sideways-scrolling
  row or a popup, while zoomed in, and with two fingers. The edit form has no swipe, so a slip
  never drops what was typed. On phones, Home and Browse also switch with a sideways swipe;
  both open scrolled just past the tabs.

## English and Hebrew

- The app **opens in Hebrew**, or in English for a user whose "My account" default says so,
  applied when the app learns who is logged in (and at once when they change it, except on
  the edit page). The login screen and guests start in Hebrew, logging out included. The
  header's toggle switches the UI and the recipe text shown, is not remembered, and is
  disabled on the edit page until Save or Cancel.
- Hebrew sets `<html lang="he" dir="rtl">`, and a swipe's direction is mirrored.
- A recipe with one language empty shows the other with a "not written yet" note.
- A model sometimes slips a third language into a recipe (Russian words in Hebrew text). When
  the shown text has a letter outside the Latin and Hebrew scripts, a note at the top of the
  recipe (logged-in users only, since the fixes are AI tools) suggests switching to the other
  language and translating from it, offered only when that version exists and is clean, and
  scanning the link again, offered only for an imported recipe. With neither, no note.

## Known gaps and accepted trade-offs

- Sharing to the app returns to the source app only when the app wasn't already open;
  otherwise Chrome may load the share into the open app, which can't close, and the page tells
  the user to tap Back.
- `ConfirmDialog` asks for focus on Cancel with `autoFocus`, but `showModal()` then moves it to
  the first button, the confirm one, so Enter confirms.
- Escape in a `ConfirmDialog` opened inside another dialog ("My account") closes the outer
  one too: React passes the inner dialog's `cancel` event up to the outer one's `onCancel`.
- **Prefetch 404s in Windows builds**: the console shows 404s for files like
  `recipe/__next.recipe.__PAGE__.txt`. Next's export names them with `path.relative()`, which
  uses `\` on Windows, so they land in subfolders the browser never asks for. Navigation still
  works (Next falls back to the page's full data file) and production builds on Linux. Don't
  turn off prefetching or rename files to work around it.
- A HEIC photo the browser can't draw gives the recipe no picture ([Pictures](./07_pictures.md#known-gaps-and-accepted-trade-offs)).
- A shared recipe's link searches by name, so it also shows other public recipes whose text
  has every word of that name, and finds nothing once the recipe is renamed, made private or
  deleted. The sharer opening their own link sees nothing either: Browse never lists one's
  own recipes.
- "Download all my recipes" embeds only the small thumbs, so its pictures look soft when
  printed large; a single recipe's file has the full picture.
- The third-language note on a recipe goes by script only, so another language written in
  Latin letters (Spanish words in the English text) doesn't bring it up.
- Multiplying the amounts is a best effort on free text, so some lines come out wrong:
  - Only units, eggs and a few common English things counted by the piece (lemon, onion)
    change form, so "2 sweet red bell pepper" stays singular. A Hebrew noun changes only
    with nothing or a known adjective after it ("2 בצלים", but "2 בצל סגול").
  - In a line that has a number, an amount in words in the middle isn't multiplied
    ("(כקופסה אחת)", "חלמון ביצה אחד").
  - Every other number in the line is multiplied, also the odd one that isn't an amount
    ("250ml measuring cup"); percents, temperatures, times and sizes after the first amount
    (cm, inch) are kept.
  - A Hebrew number word becomes digits ("שתי כוסות" ×2 → "4 כוסות").
- Crossed-off lines are kept by their place in the list, so switching the language, or an AI
  tool that changes the number of lines, can leave a different line crossed off.
- The screen stays on only where the browser has the Screen Wake Lock API, over HTTPS
  (Safari from iOS 16.4; not in some in-app browsers); elsewhere it sleeps as usual.
- The amounts in the steps go by shared words, so they can miss or add a line: a step that
  says "the dough" or "the dry ingredients" names none; "the oil" shows both "olive oil" and
  "canola oil"; an ingredient used twice (half now, half later) shows its full amount in both
  steps; and a Hebrew word that starts with ש as a prefix ("שהבצל") isn't matched.
