# Team task board plan

Status: draft for review, 2026-12-29

Add a drag-and-drop board to the existing Tasks page so the team can see what needs doing, who has it and what is
stuck. It uses the tasks already in the CRM, so there is no second task list to maintain.

## What exists today

| Already built | Missing |
|---|---|
| Title, description, type, priority, due date, assignee | A board showing everyone's work at once |
| Status: open, in progress, done, canceled | A way to show a task is stuck, and why |
| Links to a lead, deal or customer | Saved card order |
| Daily, weekly and monthly repeats | Checklists inside a task |
| Notification when a task is assigned | Comments on a task |
| List views: Today, Overdue, Upcoming, All open, Completed | Task types for website and automation work |

The sales pipeline already has a drag-and-drop board with keyboard support. The task board can follow the same pattern.

None of the 4 tasks in the local database has an assignee, and the Tasks page opens on "My tasks". Unassigned work is
therefore easy to miss, so the board should open on "Everyone".

## How the board works

### Columns

| Column | Meaning | Stored as |
|---|---|---|
| To do | Not started | `open` |
| In progress | Someone is working on it | `in_progress`, no blocked reason |
| Waiting | Stuck on a client or teammate | `in_progress`, with a blocked reason |
| Done | Finished in the last 14 days | `done` |

- Dropping a card in **Waiting** asks for a short reason, such as "Waiting for logo from client". The card shows it.
- Moving a card out of Waiting clears the reason.
- Canceled tasks do not appear on the board.
- Older finished tasks stay in the Completed list.

Waiting is not a new status because the dashboard, search and lead follow-up rules all look for `open` and
`in_progress`. A new status would make waiting tasks disappear from those places.

### Cards

Each card shows the title, linked lead or customer, assignee's initials, priority and due date. Overdue dates are red.
Clicking a card opens the existing task form.

### Filters

- Person: Everyone, My tasks, Unassigned, or one teammate
- Task type
- Priority
- Overdue only

### Permissions

These are the current database rules and do not need to change.

| Role | View | Create, edit and move | Delete |
|---|---|---|---|
| Viewer | Yes | No | No |
| Sales | Yes | Yes, including other people's tasks | No |
| Admin and owner | Yes | Yes | Yes |

## Scope

### Version 1: the board

- Board and List switch on the Tasks page
- Four columns with drag-and-drop and saved order
- Waiting reason
- Filters
- Quick add at the top of To do
- Assign to a teammate from the card
- New task types: design, development, content, automation and support

### Version 2: working together

- Checklists with progress on the card, such as 3/5
- Comments, with a notification to the assignee
- Changes from teammates appear without refreshing
- Workload count per person

### Version 3: less manual work

- Task templates. For example, "New website" creates the kickoff, content, design, build, review and launch tasks.
- Automatic template when a deal is won
- Reminders before a task is due
- Daily email summary

Version 3 reminders and emails need the CRM deployed, because they must run when your computer is off.

## Technical changes for version 1

### Database: one new migration

- Add `position` to `tasks` for card order, and fill it for existing tasks.
- Add `blocked_reason` to `tasks`, allowed only when the status is `in_progress`.
- Extend the allowed task types.
- Add an index for loading the board.

Existing tasks keep their current values. Back up first and apply with `npx supabase migration up`. **Never use
`npm run db:reset`: it would wipe the real leads in the local database.**

### App

| File | Change |
|---|---|
| `apps/crm/src/features/tasks/tasks-page.tsx` | Board and List switch, shared filters |
| `apps/crm/src/features/tasks/task-board.tsx` | New: columns, cards and dragging |
| `apps/crm/src/components/crm/task-form-dialog.tsx` | Waiting reason and new task types |
| `apps/crm/src/lib/constants.ts` | New task type labels |
| `apps/crm/src/lib/database.types.ts` | Regenerate after the migration |

Reuse `positionBetween` from `apps/crm/src/lib/pipeline.ts` for card order.

### Tests

- **Database:** viewers cannot move tasks; a blocked reason is rejected on open or done tasks; completing a repeating
  task still creates the next one, with no blocked reason.
- **Unit:** each task lands in the right column; moving a card sets the right status and reason.
- **In the browser:** drag by mouse and keyboard, filter, refresh, and check a phone-sized screen.

## Build order

1. **Database:** migration and tests. Done when all database tests pass and the lead count is unchanged.
2. **Read-only board:** columns, cards and filters. Done when every open task appears in exactly one column.
3. **Moving cards:** dragging, saved order and the waiting reason. Done when moves survive a refresh and a failed save
   puts the card back.
4. **Quick add and assigning.** Done when a task can be created and assigned without leaving the board.
5. **Final check:** `npm run check`, database tests and a browser walkthrough.

## Risks

| Risk | How to handle it |
|---|---|
| Automatic lead follow-ups crowd out project work | Type filter; consider hiding follow-ups by default |
| Tasks sit with nobody assigned | Show an unassigned count at the top of the board |
| Two people move the same card | Last move wins in version 1; live updates come in version 2 |
| Teammates cannot reach the board | The CRM runs only on one computer today; deploy it before team use |

## Decisions needed

- [ ] **Are the four columns right?** Recommended: yes. Add a Review column only if someone approves work before it is
      done.
- [ ] **Should sales follow-ups and project work share one board?** Recommended: yes, with a type filter.
- [ ] **Can everyone move everyone's tasks?** Recommended: yes for a small team. This is how permissions work now.
- [ ] **Who will use it, and when do they need access?** This decides when to deploy.
