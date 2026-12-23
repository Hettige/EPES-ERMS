# EPES & ERMS — Employee Performance Evaluation and Electronic Records Management System

One web system in two connected parts:

- **Employee Performance Evaluation System (EPES):** assign tasks, evaluate them out of 100, and run yearly performance
  appraisals with self-assessment, manager scoring and confirmation.
- **Electronic Records Management System (ERMS):** keep employee files and documents: who may see each record, how long
  it must be kept, what changed and who changed it.

**Stack:** React · TypeScript · Express · Node.js · MySQL

This is my degree final-year individual project (CIS6002 Software Engineering Dissertation Project), Cardiff
Metropolitan University, UK. It is a student project; every person, document and figure in it is sample data.

![Dashboard](docs/dashboard.jpg)

## Features

- **Dashboard:** what needs your attention, next deadlines, tasks by status, records by category and appraisal grades
- **Tasks:** a board with drag and drop, progress and notes, review and marks out of 100
- **Appraisals:** yearly cycles, twenty criteria, self-assessment, manager evaluation, confirmation and acknowledgement
- **Electronic records:** categories with retention periods, four levels of confidentiality, versions, SHA-256
  integrity checks, legal holds and controlled disposal
- **Employee files:** photo, employment details, education and work experience; activate and deactivate accounts
- **Calendar:** events, task deadlines, appraisal cycle dates and retention dates
- **Reports:** employee, task, appraisal, records and audit reports as PDF, Excel or CSV
- **Notifications and email:** in the app, and by email when SMTP is set
- **Administration:** appraisal cycles, retention schedule, departments, account requests and audit trail
- **Tables and cards:** search, filters, sorting, paging and CSV export of the filtered rows
- **Light and dark colours**, and a layout that fits phones

| Home page | Dark mode |
| --- | --- |
| ![Home page](docs/home.jpg) | ![Dark mode](docs/dark.jpg) |

| People | Task board |
| --- | --- |
| ![People](docs/people.jpg) | ![Task board](docs/tasks.jpg) |

| Records | One record with its versions |
| --- | --- |
| ![Records](docs/records.jpg) | ![Record](docs/record.jpg) |

| Appraisal | Calendar |
| --- | --- |
| ![Appraisal](docs/appraisal.jpg) | ![Calendar](docs/calendar.jpg) |

![Reports](docs/reports.jpg)

## Try it (Windows)

1. Install [Node.js](https://nodejs.org) 24 or later.
2. Install MySQL 8 — the easiest way is [WampServer](https://www.wampserver.com/en/). Start it and wait until it is running.
3. Download this project (green **Code** button → **Download ZIP**) and extract it.
4. Double-click `start.bat`. The first run installs the packages, so it needs an internet connection.
5. The system opens at http://localhost:4002. Press **Sign in** and use a demo account below.

The database `erms` is created automatically with sample data. The default settings expect MySQL user `root` with no
password on port 3306; if yours differ, edit `.env` (created on first run) and start again.

On macOS or Linux: `cp .env.example .env`, then `npm install`, `npm run build`, `npm start`.

## Demo accounts

All use the password `Demo@1234`.

| Username | Role | Can do |
| --- | --- | --- |
| admin | Administrator | Everything, including settings, password resets and disposal of records |
| officer | Records officer | All people and records, verification, legal holds, confirming appraisals, appraisal cycles and retention schedule |
| manager | Manager | Own team: add people, assign and review tasks, evaluate appraisals |
| employee | Employee | Own profile, records, tasks and self-assessment |

These are for local demonstration only. For real use, set `DEMO_DATA=0` in `.env` **before the first start**: only
`admin` is created, with the password `ChangeMe@123`, which must be changed at first sign-in, and no sample people or
documents are added.

### Things to try

1. Sign in as `employee` and file a record under *Records*. It waits for verification.
2. Sign in as `officer`, open that record, verify it, then press *Check integrity*.
3. Sign in as `manager` and assign a task to the employee. Drag it across the board.
4. Sign in as `employee`, start the task and submit it for review.
5. Sign in as `manager`, mark it completed and evaluate it.
6. Sign in as `admin`, open *Reports* and download the records register as PDF.

## Electronic records

A record is a file with a description: title, category, person, classification, record date and tags. Its reference,
such as `CON-00004`, comes from the category code.

**Filing and verification.** Records filed by employees wait for the records office to verify them.

**Classification** decides who may open a record. The records office and administrators see all of them. Everyone
else sees the records they filed, their own and their team's records unless restricted, and organisation-wide records
marked public or internal. Only the records office can file restricted records.

**Versions and integrity.** A new file never replaces the old one. Each version keeps its SHA-256 fingerprint, and
*Check integrity* confirms that the stored file has not changed. Downloads and checks are written to the history.

**Retention and disposal.** Each category has a retention period:

| Code | Category | Kept for |
| --- | --- | --- |
| CON | Employment contracts | 7 years |
| CRT | Qualifications and certificates | 10 years |
| APP | Performance records | 6 years |
| TMS | Timesheets and attendance | 3 years |
| POL | Policies and procedures | 5 years |
| COR | Correspondence | 2 years |

I chose these periods for the project; they can be changed under *Administration*. When a period ends, the records office is
notified. Only an administrator can dispose of a record, with a reason, and not while it is under a **legal hold**.
Disposal destroys the files and keeps the description and the audit trail.

Files may be PDF, Word, Excel, PowerPoint, text, CSV, PNG or JPEG, up to 10 MB. A file whose content does not match
its type is rejected.

## Task cycle

Assigned → in progress → awaiting review → completed → evaluated.

Cards can be dragged between *To do*, *In progress*, *Review* and *Done*, forwards and backwards, as far as your role
allows. Nobody reviews their own task unless they are an administrator. Evaluated tasks are locked, because the mark
is part of the record. Dragging needs a mouse; on a phone, open the task and use its buttons.

| Evaluation measure | Marks |
| --- | --- |
| Deadline met | 10 |
| Percentage of work done | 20 |
| Independent work | 20 |
| Performed according to criteria | 20 |
| Quality of the work | 20 |
| Co-operation | 10 |

## Performance appraisal

1. An administrator or records officer opens a cycle. A draft is created for every active person who has a manager.
2. The employee may complete a self-assessment.
3. The manager scores twenty criteria from 0 to 5, for a total out of 100.
4. The records office or an administrator confirms it, or returns it with a reason.
5. The employee then sees the manager's marks and acknowledges them.

Grades: 85 and above *Outstanding*, 70 *Above standard*, 55 *Meets expectation*, 40 *Below standard*, otherwise
*Needs improvement*.

## Reports

| Report | Contents |
| --- | --- |
| Employee register / data sheet | List of staff, or one person's details, education and experience |
| Task report | Tasks with status and marks |
| Performance appraisals | Totals and grades; criterion by criterion for one person |
| Records register | References, classification and keep-until dates |
| Audit trail | Who did what and when (records office and administrators) |

Filter by person, department and dates, then download as **PDF, Excel or CSV**. Each report contains only what the
person downloading it is allowed to see, and each download is logged.

## Notifications and reminders

- **In the app:** the bell shows new tasks, notes, reviews, evaluations, records to verify, appraisals and events.
- **Reminders:** checked hourly for tasks due within two days or overdue, today's events and records past retention.
- **Email copies (optional):** off until you add a mail account; see below.

## Email setup (optional)

Email is off until you give the application a mail account. Without it everything else works, including in-app
notifications.

1. Open the `.env` file in the project folder with Notepad. `start.bat` creates it on the first run.
2. Fill in your mail account. This is a Gmail example:

   ```ini
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=youraddress@gmail.com
   SMTP_PASSWORD=your-16-letter-app-password
   MAIL_FROM=youraddress@gmail.com
   APP_URL=http://localhost:4002
   ```

3. Gmail needs an [app password](https://myaccount.google.com/apppasswords), not your normal password. Turn on
   2-Step Verification first. Other providers give you their own host, port and password.
4. Restart the application (close the window and run `start.bat` again).
5. Put a real email address on your profile. The demo addresses (`@example.org`) do not receive mail.
6. Sign in as `admin` and open *Administration* → *Inbox and email* to see whether messages were sent. A failed
   message is tried three times and its error is listed there.

People receive notification emails only if their account has an address and email notifications are ticked on their
profile. With email on, *I forgot my password* sends a reset link that works for one hour; with email off, the
administrator is notified instead.

On a hosted server, set `APP_URL` to your own `https://` address so that the links in emails work. Some hosting
providers block outgoing SMTP ports. Never commit or share your `.env` file.

## Security

- Passwords are stored as salted scrypt hashes; new and reset accounts get a temporary password that must be changed
- Sign-in locks for five minutes after five wrong attempts; sessions end after eight hours
- Session cookies are HTTP-only and same-site, and marked secure on `https`
- Requests that change data are protected against cross-site forgery
- Database queries are parameterised, and security headers including a content security policy are set
- Permissions are checked on the server for every request
- Sign-ins, changes, downloads and report exports are written to the audit trail

## Development

- `npm run dev:api` and `npm run dev:web` — live reload (web on http://localhost:5173)
- `npm run typecheck`

```text
client/   React screens
server/   Express API, reports, email and reminders
shared/   Rules used by both
docs/     Screenshots
```

## Hosting on a server

1. Install Node.js 24 and MySQL 8. Create a MySQL user for this application only, with its own password.
2. Copy the project, without `node_modules`, `.env` and `uploads`, then run `npm install` and `npm run build`.
3. Create `.env` with: the database user, `DEMO_DATA=0` (before the first start), `APP_URL=https://your-address`
   and the `SMTP_*` values (see *Email setup*).
4. Put a reverse proxy with an HTTPS certificate (Caddy, nginx or IIS) in front of `http://127.0.0.1:4002`.
5. Keep `npm start` running as a service, and back up the database and the `uploads` folder together.

## Limits

- PDF reports print Latin text only.
- Stored files are not encrypted or scanned for viruses by the application; protect the server's `uploads` folder.
