# Branches, roles, employees and attendance

## Branches
- A **Super Admin** creates branches (Branches page) and works in one branch at a time, chosen with the branch box in the top bar. Switching reloads every page for that branch.
- Everything else belongs to exactly one branch: customers, suppliers, designs, stock, bills, payments, employees, attendance, photos and the activity log. A branch never sees another branch's records, in lists, profiles, reports or the dashboard.
- Design numbers (D-1001) and invoice numbers start again in every branch, and stock codes only need to be unique inside a branch.
- This is enforced on the server for every database call, not only hidden in the screens. Anything sent by a branch user to reach another branch is ignored.
- Switching a branch off locks out everyone in it. Nothing is deleted. At least one branch always stays on.

## Roles
- **Super Admin**: all branches, branches, users, permissions. Only a Super Admin creates users or branches.
- **Manager, Accountant, Stock Manager, Staff**: always inside one branch, assigned when the Super Admin adds the user (Users page). Permissions per role are edited under Users > Roles and permissions.
- A manager can add employees (and give them a login) for their own branch, but those logins are always role Staff. Only a Super Admin can give an employee login a different role.

## How employees sign in
1. A manager opens **Employees > Add employee**, ticks **Let this employee sign in** and enters a username (for example their phone number) and a password. No email is needed.
2. The employee opens the normal login page and types the username and password.
3. They see the dashboard with a **Check in / Check out** card, and the **Attendance** page with their own month. They cannot see anyone else's attendance or the employee list.
4. Forgotten password: a manager uses the key icon on Employees, or the Super Admin uses the key icon on Users. Nothing is emailed.
5. When an employee is marked as left, their login stops working at once. Marking them as working again turns it back on.
Usernames are unique across all branches, because the login page has no branch box.

## Attendance
- The manager marks the **Daily register**: Present, Half day, Absent or Leave, with optional in/out times and a note. Past days can be corrected, future days cannot be marked.
- Employees with a login can **check in and out** themselves. The time comes from the server clock (Indian time), not from the phone. A manager's Half day or Leave mark is respected.
- **Monthly** shows the whole month per employee, with payable days (a half day counts 0.5), and downloads as Excel.

## Upgrading an existing database
Run `npm run seed` once after updating the code (and once against Atlas). It puts all older records into the first branch (called Main Branch, rename it under Branches), keeps the numbering going, and replaces the old database indexes with the per-branch ones. It is safe to run again.
