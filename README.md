# ERMS: Electronic Records Management System

Final-year individual degree project (CIS6002 Software Engineering Dissertation Project),
Cardiff Metropolitan University, UK.

A web application that keeps employee records, work assignments and performance reviews in one
secure place.

![Dashboard](docs/dashboard.jpg)

## Features

| Area | What it does |
| --- | --- |
| Electronic records | File documents by category, classify them (public to restricted), keep every version, check integrity with SHA-256, apply legal holds, and dispose of records once retention ends |
| Employee files | Profiles with photo, employment details, education and work experience; activate and deactivate accounts |
| Tasks | Assign with priority and dates, track progress and notes, submit for review, evaluate out of 100 |
| Appraisals | Yearly cycles, twenty criteria, self-assessment, manager evaluation, confirmation or return, acknowledgement |
| Calendar | Events, task deadlines, cycle dates and retention dates |
| Reports | Employee, task, appraisal, records and audit reports as PDF, Excel or CSV |
| Notices | In-app notifications, plus email when an SMTP server is set |
| Administration | Appraisal cycles, retention schedule, departments, account requests and audit trail |
| Public pages | A home page with the features, and an account request page |

| Records | Task board |
| --- | --- |
| ![Records](docs/records.jpg) | ![Task board](docs/tasks.jpg) |

![Appraisal form](docs/appraisal.jpg)

## Design

A clean navy and blue interface with a dashboard, sidebar navigation with icons, card, board and table
views with filters, drag and drop on the task board, profile pages, score rings, light and dark colours and a layout that fits phones.

## Run it on Windows

1. Install [Node.js](https://nodejs.org) 24 or newer.
2. Install [WampServer](https://www.wampserver.com) (or any MySQL server) and start it.
3. Download this project (**Code** then **Download ZIP**) and unzip it.
4. Double-click `start.bat`. The first run installs and builds, then opens <http://localhost:4002>.

The database `erms` and its tables are created automatically with sample data.

| Role | Username | Password |
| --- | --- | --- |
| Administrator | `admin` | `Demo@1234` |
| Records officer | `officer` | `Demo@1234` |
| Manager | `manager` | `Demo@1234` |
| Employee | `employee` | `Demo@1234` |

All sample people are fictitious.

## Settings

Copy `.env.example` to `.env` to change the database, port or other settings.

For real use set `DEMO_DATA=0` before the first start: only `admin` is created, with the password
`ChangeMe@123`, which must be changed at first sign-in. Run behind HTTPS and set `APP_URL` to the
public address.

## Email setup (optional)

Without this, notifications appear inside ERMS only.

1. Get SMTP details from your mail provider. For Gmail, turn on 2-Step Verification and create an
   [app password](https://myaccount.google.com/apppasswords).
2. In `.env` set:

   ```ini
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=you@gmail.com
   SMTP_PASSWORD=your-app-password
   MAIL_FROM=you@gmail.com
   APP_URL=https://your-address
   ```

3. Restart ERMS. Give each account a real email address under its profile.
4. Check delivery under **Administration** then **Inbox and email**.

## Built with

React, TypeScript, Node.js, Express and MySQL.
