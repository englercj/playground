# Design review · Pixi Playground

**Accepted visual direction · editor and identity revisions · December 7, 2026.** Start with the [gallery](mockups/discover.png), then open the [new editor](mockups/new.png) and the [shared project](mockups/editor.png). All pages use the same [pixel bunny master](brand/pixel-bunny.png). Open the [clickable layout review](mockups/review.html) locally to follow the desktop file flows.

## Pages and navigation

| URL | Page and primary action |
| --- | --- |
| `/` | Discover recent public playgrounds. Submitted search and tag filters live in URL query parameters so Back restores the view. |
| `/new` | Open a local starter with code on the left and running output on the right. Save asks for an account when needed. |
| `/p/:slug` | Shared editor. An owner saves changes, another creator forks, and any signed-in visitor can claim an unowned import. Desktop and mobile share the URL. |
| `/u/:creatorId` | Public gallery of the current owner’s listed playgrounds. Open from a linked byline on a card or in the editor. |
| `/me` | My playgrounds. Reopen, manage visibility or delete an owned project. A signed-out visit opens sign-in with return to this URL. |
| Unknown route or missing slug | Unavailable page with a route back to discovery and a way to start fresh. |

Authentication callback, project settings, share, claim and delete are transient states of these pages. The brand returns to Discover. The site header places Discover and My playgrounds beside **+ New playground**. The workbench uses that space for the project title and editing actions. A project menu includes library access and account/sign-out controls. Preserve any unsaved local draft when moving between views.

The same editor opens for guests, owners and other signed-in visitors. Render the source and preview from the shared snapshot. Resolve the byline actions, Save or Fork, and personal library from the current session. The running preview stays inside the workbench on desktop and in the Preview tab on mobile. Signing in returns the visitor to the initiating action with their draft and cursor preserved. [Preview and session architecture](architecture.md#runtime-topology)

## Discover

![Discover homepage with tag filters and six colorful playground stills](mockups/discover.png)

Lead with “Recent playgrounds.” At desktop width the first row of artwork starts directly below a title, search field with a Search button, and tag filters. Enter and Search apply the text. Typing keeps the current results visible. Tag clicks and Load more act immediately on the submitted query. Cards have a 16:9 still, title and author byline. Keep titles to two lines and use the full name on the destination. Empty titles read “Untitled playground.” Owned projects show the current owner. Ownerless imports show an underlined **Unclaimed** button in the byline position. Activating it opens the claim window. Opening the card itself goes straight to the editor. The artwork and title link to the project. The byline is a separate underlined link with its own keyboard focus target. Show the linked name beside the title in both desktop and phone editors. A card opens the project, with scroll position and filters restored on return. Use Load more with a stable cursor and visible result count for the current page of results.

Render lightweight placeholders while loading. Lazy-load stills below the fold. If a still is missing, use a deterministic two-color project pattern with the project title underneath. An empty search offers Clear filters. A failing feed offers Retry while leaving New playground available. At launch hover adds a visible link cue. Review live hover only after measuring the costs in [Exploration](exploration.md).

## Creator gallery

![Public playgrounds by mira with two cards linking to their editors](mockups/creator.png)

Use the Discover card layout under “Playgrounds by {display name}”. The count, stills and pagination cover only publicly listed, active playgrounds owned by this creator. Open a card to edit locally and use Back to return to the same gallery position. A known creator with no listed work shows “No public playgrounds yet”. Use the stable public account ID in the URL so a display-name change preserves bookmarks. Keep email, login identifiers and account usage in private account views.

## New playground

![New local editor with a Pixi starter and live orbit preview](mockups/new.png)

Open directly into a version-matched starter. The new and shared mockups use the same editor, orbital artwork, camera framing and preview toolbar. Change the starter’s speed or ring count in the first visible lines. “On this device” distinguishes local persistence from a shared link. New drafts default to Public. First Save uses the current draft settings and opens GitHub sign-in only if needed. Source files and folders stay on this device. Uploads prompts a guest to sign in. Signing in preserves the draft and cursor. A new project needs its first Save before the upload picker opens.

## Shared editor

![Desktop editor with a file tree, two code tabs and an orbit animation on the right](mockups/editor.png)

Start with an approximately even split. The left side includes a collapsible 176–208 px tree, tab strip and code. The right side reserves its full drawing area for output, with run state, canvas size and expand above. The divider supports dragging, arrow keys and reset. The collapsed console spans the bottom, and errors reveal a count and a link to the relevant file/line. File switching remains available during a build. The preview toolbar owns Refresh and Fullscreen. Refresh rebuilds the current draft and resets the scene. Fullscreen expands the preview and keeps an exit control available.

Owners can select their title to edit it in place. Visitors see a read-only title. On both sizes, **··· → Project details** shows description, visibility, version, tags, owner status and permitted fork links. The Files tree ends with two labeled buttons, **Uploads** and **Runtime & packages**. Share shows current visibility, **Copy playground link**, and **Copy link to file and line** for the active saved source. [Link states and fallback](editor-interactions.md#file-and-line-links) For an unsaved draft, share offers Save first.

| Person or state | Primary action | Feedback |
| --- | --- | --- |
| Owner | Save | “Edited” → “Saving…” → “Saved”. Disable Save during the request. If publication fails after the DB commit, show “Saved to My playgrounds; share link unavailable.” |
| Visitor viewing someone else’s work | Fork | Local edits remain possible. Fork keeps those edits and links to the original playground. |
| Visitor viewing a legacy import | Fork | The Unclaimed byline opens the claim window. Confirming assigns ownership after sign-in. |
| Opening a shared link | Preview starts automatically | Use the still during startup. Ask for access to an external origin only when the project needs it. Live controls later rebuilds on edits. |
| Compile/runtime failure | Open console | Keep source editable. Distinguish failed build, runtime exception and missing resource. Label stale output. |
| Offline or out of quota | Keep editing | Show the failed remote action and actual limit. Display “On this device” only after local persistence succeeds. |

Use Cmd/Ctrl+S for Save and Cmd/Ctrl+Enter for Refresh. Offer equivalent buttons, a keyboard shortcut reference and a way to leave Monaco using its accessible tab-focus mode. Restore focus to the originating control after a dialog. Screen-reader status updates announce saved, failed or ready once per action.

### Overflow menus

Project, file and library-row ellipses open compact dropdowns anchored to the pressed button on desktop and phone. Use the dark workbench surface, rounded corners, a fine border and a highlighted focused row. Flip the dropdown above the trigger when space is short and keep it inside the viewport. Selecting an item closes the dropdown before opening its destination. Outside click and Escape dismiss it. Arrow keys navigate the items and Escape restores trigger focus. [Project menu](mockups/project-menu.png) · [Phone menu](mockups/mobile-project-menu.png)

### Owner title

![Owner editing the title inline with check and X buttons](mockups/title-edit.png)

Open an owned project from My playgrounds and select its title. The input takes its place. The check or Enter saves **only the title**. The X or Escape restores the displayed title. Leaving the field does not submit it. On a phone the input and both controls stay in the header. [Mobile title edit](mockups/mobile-title-edit.png) While saving, keep the input visible. On failure, display the error and let the owner submit again. Keep the slug, cursor, unsaved source and attachments intact. [Title transaction and acceptance](editor-interactions.md#owner-title)

### Preview performance and console

![Expanded desktop console with source-linked messages beneath the editor and an FPS graph in the preview toolbar](mockups/console.png)

**FPS.** Keep the number and a ten-second sparkline together in the preview toolbar, outside the canvas, so authors can see performance without covering their scene or adding code. Update the number up to four times a second. Label the measure “Preview FPS” on hover or keyboard focus and give the graph a numeric range that accommodates high-refresh displays. Before a run show a dash, on Stop show “Paused”, and when the previous run stalls mark the sample stale. Display “Browser Hz” for a fallback that only observes browser animation callbacks. Give assistive technology a textual value on focus and avoid announcing every sample. Both sizes draw the same mint line and a translucent mint fill fading to transparent at the baseline. The phone graph uses a shorter drawing area and the same time window. Reduced-motion mode keeps the numeric readout and a static history on demand.

**Console.** The same terminal icon and Console label appear in both states. A neutral outline means closed. A tinted fill, bright border and inset underline mean open. The button exposes `aria-expanded` and controls the drawer region. Select Console or its error-count badge to open a resizable bottom drawer across both panes. Default height is about one third of the workspace. Keep the canvas and source visible. An error changes the badge and status text; the editor keeps keyboard focus. On phones the same control opens a bottom sheet with the same active toggle and focus return.

| Row | Where it comes from | What the author can do |
| --- | --- | --- |
| Run started / stopped, build diagnostic | Editor and build worker | Identify the run, or jump to the file, line and column for a build error. |
| Log, info, debug, warning or error | The playground's console calls and its dependencies | Inspect bounded object previews, filter by severity or message text, and read the repetition count on collapsed rows. |
| Exception or rejected promise | Preview frame | Expand a trimmed stack and select a source-mapped project frame. Show an external filename as plain text when source is unavailable. |
| Missing script, texture or asset | Loader or runner | See the resource name and reason; select the related project file when known. |

Rows carry severity text/icon, a timestamp derived from the run start and elapsed time, and a short source location. Collapse identical consecutive messages within a run. Clear empties the local buffer; each new run starts a fresh group and clears the previous group by default. Empty, filtered-empty and overflow states read “No messages yet”, “No matching messages” and “N messages omitted”. Render console output safely as text. The filter edits the view only. Logs and performance samples are session-local. [Runner and build-worker behavior](architecture.md#preview-fps-and-console-transport)

### Mobile editor

![Narrow editor with Preview, Code and Files views and a touch-sized fork action](mockups/mobile.png)

![Mobile workbench showing the console bottom sheet beneath the preview toolbar](mockups/mobile-console.png)

Below 760 px, replace the split with Preview, Code and Files tabs. New projects and ordinary shared links open Preview and start automatically. A link to an existing source file opens Code at the linked line while preview startup proceeds. Mount the code editor on demand. Keep a plain-text fallback for touch editing, with an explicit file selector. The overflow menu contains Share, details and account actions. At intermediate widths collapse the tree before sacrificing the code/canvas split. Test a 360 px phone, a tablet in both orientations, 200% zoom and an external keyboard.

![Mobile Code with open files, current path, syntax colors and line numbers](mockups/mobile-code.png)

Code shows the active path and open file tabs above a horizontally scrollable editor. Selecting a file in Files switches to Code. Returning from Preview restores the active file, cursor, scroll and selection. When the keyboard opens, resize the editing area and keep the insertion point visible.

![Mobile Files with the project tree, Add action and per-row actions](mockups/mobile-files.png)

Files uses a full-width tree. Tap a folder to expand or select it. The header’s **+ Add** targets the selected folder, a file’s containing folder, or the root when nothing is selected. A row’s **···** opens its actions. Keep row buttons accessible by touch and keyboard, with the file path in their accessible names.

### Adding and removing files and folders

| Step | Desktop | Mobile |
| --- | --- | --- |
| Choose what to add | Select the parent in Files and open **+**. Choose New file or New folder. [Add menu](mockups/desktop-add-menu.png) | In Files tap **+ Add**. The sheet names the parent and offers both types. [Add sheet](mockups/mobile-add.png) |
| Enter a name | Type inline under the parent. Enter creates the item and Escape cancels. [File](mockups/desktop-add.png) · [Folder](mockups/desktop-folder.png) | The sheet shows the destination and focuses Name. Tap Create or Cancel. [File](mockups/mobile-name.png) · [Folder](mockups/mobile-folder.png) |
| Rename a file or folder | Choose **Rename** in the row dropdown and edit the name in place. Enter commits. Escape cancels. [Inline rename](mockups/rename.png) | Tap **Rename**, edit the same row, then use the keyboard’s Done action. [Phone rename](mockups/mobile-rename.png) |
| Choose an item to delete | Open its row dropdown and choose **Delete**. [Row actions](mockups/desktop-actions.png) | Open **···** on the item and tap **Delete**. [Row actions](mockups/mobile-actions.png) |
| Confirm removal | Show the path, affected file count for folders, and a named Delete action. [File](mockups/desktop-remove-file.png) · [Folder with two files](mockups/desktop-remove.png) | Use the same copy in a bottom sheet. Cancel returns focus to the row. [File](mockups/mobile-remove-file.png) · [Folder with two files](mockups/mobile-remove.png) |

After creation, select the new folder or open the new file in Code. An empty name, reserved path, duplicate or file/folder collision leaves the field focused with an inline explanation. Empty folders survive Save and reload. Set a replacement entry in Project details before deleting the entry file or a folder containing it. The draft entry picker lists existing source files and applies locally. After removal, close affected tabs, focus the nearest surviving item and offer Undo in the draft. Broken imports link to the referring line. These actions update the local draft immediately. The next authenticated Save publishes the changes.

### Uploads

![Uploads manager listing an asset with copy and remove actions](mockups/uploads.png)

Open **Files → Uploads** on desktop or phone. Guests see **Sign in to use Uploads**, with **Continue with GitHub** and **Cancel**. A signed-in user must Save a new project or Fork someone else’s project before opening the picker. Owners choose one image or JSON file, review its size and confirm **Upload**. Each saved row offers **Copy URL** and confirmed removal. Changes in this panel affect the saved attachments immediately and preserve unsaved code edits. [Guest prompt](mockups/guest-uploads.png) · [Mobile manager](mockups/mobile-uploads.png) · [Attachment lifecycle](editor-interactions.md#uploads)

### Runtime and packages

![Runtime and packages panel with an exact Pixi version, the installed dependency list and Add dependency action](mockups/runtime.png)

Select **Files → Runtime & packages** to inspect the runtime mode, view the pinned Pixi version and add or remove browser packages. Choose **Add dependency**, then choose Catalog, npm or External URL. At launch Catalog shows only the pinned modern Pixi preset marked **Included**. Authors can enter an npm name and exact version or paste an external HTTPS URL for other dependencies. For a URL choose ES module and an import name, or Classic script and its execution order. The list identifies each dependency’s source, version or host. [npm entry](mockups/package-npm.png) · [External script](mockups/package-url.png) **Apply to draft** updates available editor types and schedules a preview rebuild when Live is enabled. Cancel discards panel changes. The phone uses a bottom sheet with the same choices. [Mobile runtime panel](mockups/mobile-runtime.png) · [Runtime resolution and failures](editor-interactions.md#runtime-and-packages)

## My playgrounds

![Personal library with usage, visibility and row actions](mockups/library.png)

A compact row is easier to scan than a large gallery card when the author already knows their work. Each row has a still, title, visibility, last save and an actions menu. Load up to 200 owned summaries together. Filter titles and switch between Last saved and Title in the browser. Always show two labeled meters, each with used and maximum values. **Playgrounds** counts active owned projects. **Storage** combines project data in Postgres and uploaded file bytes, with each subtotal visible. For example, 2 MiB of project data and 6 MiB of uploads appear as 8 / 50 MiB. Show available bytes and projected usage in the upload picker. At a limit, name the exhausted allowance and keep local editing and deletion available. [Accounting rules](architecture.md#account-limits) A new account sees “Your first playground starts here” and one New playground action. On phones stack visibility and date beneath the title.

![Signed-in upload picker showing project data, upload bytes and the projected total after upload](mockups/upload.png)

The owner sees the file size, projected total and “Anyone with the file link can view it” before confirming the upload. Cancel returns to the manager.

Open the project for editing, or use the row menu to copy link, change visibility or delete. The delete confirmation names the project and explains that old links will stop opening it. Existing forks keep their independent content. A successful delete returns focus to the next row. A failed delete keeps the row and the user’s place.

## Unavailable page

![Unavailable playground with a broken orbit illustration and discovery action](mockups/missing.png)

Use the same missing-project message for unavailable links. A connection error shows Retry. A device draft is available only if the browser kept it. Keep Discover and New playground reachable without sign-in.

## First save and legacy claim

![First-save sign-in dialog with GitHub and Keep editing](mockups/signin.png)

Keep the bunny mark in the app header. Use the GitHub mark or a text-only button for the identity provider. Persist the draft before leaving for GitHub. If local storage is full or disabled, explain before redirect that unsaved edits may be lost and offer to stay in the editor. In **··· → Project details → Visibility**, show “Public · appears in Discover” and “Unlisted · anyone with the link can open it.” Before first Save, Apply updates the local draft. After Save, owners use the same control to update the saved listing. A Save uses the current title and visibility directly. [Visibility settings mockup](mockups/visibility.png) Reopen the pending action after OAuth completes. Sign-in from the library uses the same dialog with a library-specific heading.

![Claim window opened by activating the Unclaimed byline](mockups/claim.png)

Open this window only when someone activates **Unclaimed** in Discover or the editor. Its **Claim playground** action starts sign-in if needed and assigns the project after authentication. Cancel or Escape returns focus to that byline without submitting a claim. On success show the account as owner. If another account claimed it first, refresh the owner and offer Fork.

## Visual specifications

| Element | Specification |
| --- | --- |
| Color | Shell `#F7F5F0`, text `#191B20`, secondary text `#595963`, primary action/focus on ivory `#AE1753`, white action text. Workbench `#15171C`, panel `#20232B`, editor text `#F4F2EE`, bright focus on dark `#FF80B1`. Success pairs “Saved” with a check, Live pairs a dot with a label. |
| Action icons | Use **Lucide** outline icons at 18–20 px with a 2-unit stroke on a 24-unit grid. Place one before each major action label. New playground uses Plus, Save uses Save, Share uses Share 2, Fork uses Git Fork and Console uses Terminal. Keep the bunny as the brand mark. Icon-only toolbar buttons get accessible names and tooltips. Hide decorative SVGs from assistive technology. Bundle only the selected icons locally and retain their notices. [Lucide guide](https://lucide.dev/guide/lucide) · [License](https://lucide.dev/license) |
| Typography | Self-host Instrument Sans for UI, weights 400/500/650/700, fallback system sans. IBM Plex Mono regular/medium for code and diagnostics, fallback monospace. Desktop heading 40/46 px, mobile 30/36, card title 18/24, body 16/24, compact labels 14/20, code 14/22 with user-adjustable size. |
| Geometry | 4 px spacing unit, 8 px control radius, 10 px thumbnail radius. Gallery max width 1440 px with 24–40 px gutters, 20–24 px card gaps. Three columns above 1100 px, two from 640 px, one below. Workbench fills the viewport. Keep at least 44 px touch targets. |
| Motion | 120 ms focus/hover color, 160 ms panel reveal, no moving layout on card hover. Cancel animation on navigation. Reduced-motion mode removes transitions and automatic decorative motion, leaves Stop preview available from the workbench menu and Refresh in the toolbar. |
| Accessibility | Target WCAG 2.2 AA. Verify actual text/control contrast, visible focus on both backgrounds, logical heading order, tab/arrow navigation, dialog focus trap and Escape. Give canvas an accessible name and a text description from the project. Treat redundant card stills as decorative when the adjacent title names the link. |

The mockups establish composition, hierarchy and palette. Use the route table for navigation and the state rules for enabled actions. Use the bunny icon master throughout. Code and release numbers in the images are illustrative.

## Artwork and review

Use the [pixel bunny icon master](brand/pixel-bunny.png) in the masthead, mobile header and favicon. Its two upright ears and square eyes should remain distinct at 16 px. The square master has an opaque raspberry background extending to every edge and a white pixel bunny. Render that file directly on both shell colors. Apply any corner radius in the UI. Derive favicon sizes from the master. Keep the disconnected-orbit illustration for the unavailable page and a deterministic pattern for missing stills. Use original or licensed starter textures and keep their attribution with each runtime pack. Gallery cards should use actual captures from published demos. The generated orbit, ocean and orchard are review examples. Verify font licenses before shipping self-hosted files.

The [mockup prompt sheet](mockups/prompts.md) describes the reusable artwork and how to navigate the review states. Review the toolbar and expanded drawer at desktop and mobile widths, and the icon at favicon size.
