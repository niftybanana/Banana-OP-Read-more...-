Download the repository ZIP
Click the green <> Code button near the top right of the repository page and select Download ZIP.

Verification: A .zip file named Banana-OP-Read-more...-main.zip finishes downloading to your Downloads folder.

Extract the files
Right-click the downloaded .zip file, choose Extract All... (Windows) or double-click it (Mac), and extract it to an easy-to-find folder (like your Desktop or Documents).

Verification: You see an unzipped folder containing package.json, index.html, src, and vite.config.ts.

Open a terminal inside the extracted folder

Windows: Open the extracted folder, click the address bar at the top, type cmd, and press Enter.

Mac: Right-click the extracted folder and choose New Terminal at Folder.

Verification: A terminal window opens showing the path to your extracted folder.

Check that Node.js or Bun is installed
Since the project includes a bun.lock file, either Bun or Node.js (npm) will work. Run one of these commands:

Bash
node -v
(If you get an error saying node is not recognized, download and install the LTS version of Node.js from nodejs.org, then reopen the terminal.)

Verification: A version number like v20.x.x or v22.x.x appears.

Install the project dependencies
In the same terminal window, run:

Bash
npm install
(Or run bun install if you have Bun installed.)

Verification: A new node_modules folder appears in your project folder without red error messages.

Configure environment variables (if required)
If the app relies on environment variables (notice the .env.example file in the repo), copy .env.example and rename the copy to .env, then fill in any required API keys or Firebase values. You can skip this step first to see if it already runs with the included firebase-applet-config.json.

Start the app and play
Run the development server:

Bash
npm run dev
(Or bun run dev if using Bun.)

Verification: The terminal displays a local URL (usually http://localhost:5173). Hold Ctrl (Windows) or Cmd (Mac) and click that link—or paste it into your browser—to open and play the 3D Banana clicker.
