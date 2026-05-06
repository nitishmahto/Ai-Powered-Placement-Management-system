# ai powered placement management system

## Quick Start

### Step 1: Install Node.js
Use Node.js v18 or newer:
https://nodejs.org

### Step 2: Install backend dependencies
```bash
cd backend
npm install
```

### Step 3: Start local Ollama AI
Keep these values in `backend/.env`:
```env
OLLAMA_BASE_URL=http://localhost:11434/api/chat
OLLAMA_MODEL=llama3.2:1b
```

Then start Ollama and make sure the model is installed:
```powershell
ollama run llama3.2:1b
```

Without Ollama, login and auth still work, but AI Assistant, Resume Analyzer, and ATS Comparison will not work.

### Step 4: Start the backend server
```bash
cd backend
npm start
```

### Step 5: Open in browser
```text
http://localhost:5000/login.html
```

## Project Structure
```text
smartats/
|-- frontend/
|   |-- login.html
|   |-- index.html
|   |-- style.css
|   `-- script.js
`-- backend/
    |-- server.js
    |-- .env
    `-- src/
        |-- controllers/
        |   |-- auth.controller.js
        |   `-- ai.controller.js
        |-- routes/
        |   |-- auth.routes.js
        |   `-- ai.routes.js
        |-- services/
        |   `-- auth.service.js
        |-- models/
        |   `-- User.model.js
        `-- middleware/
            |-- auth.middleware.js
            |-- validate.js
            `-- rateLimit.js
```

## AI Features
- AI Assistant - career advice, resume tips, interview prep
- Resume Analyzer - ATS score, skill gaps, suggestions
- ATS Comparison - resume vs job description matching

## Flow
1. Open `login.html`
2. Choose Student or Company
3. Register or log in
4. Use the dashboard, profile, jobs, analytics, and AI tools
5. Logout returns you to the login page

## MongoDB
- `DB_URI` is configured in `.env`
- If MongoDB is unavailable, some app areas can fall back to temporary in-memory storage
