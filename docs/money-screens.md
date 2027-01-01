# Parties, purchases, cash book, stock statements and the Design Book

## Navigation
Phone bottom bar: **Parties, Billing, Stock, Design Book, More**. More holds Cashbook, Reports, Employees, Attendance, Settings, Branches, Users and your profile. The Dashboard was removed; the app opens on Parties. Every list row opens its detail when tapped anywhere (not only the name).

## Parties (khata style)
- One screen for **Customers** and **Suppliers** (toggle at the top).
- **You will give / You will get** sit above Download report in both tabs. You will get = customers who owe you, plus suppliers you paid in advance. You will give = suppliers you owe, plus customers who paid in advance.
- Search, A-Z filter (customers), category filter and categories (suppliers), notes when creating.

## Purchases (Billing > Purchases)
- Add purchase: choose the supplier, then for every line either an existing stock item or a **new item** (name, category, unit, selling rate, photo). Saving adds the goods to stock at once, with their photos, and the amount becomes money you owe the supplier (visible in the supplier's ledger and in You will give).
- "Paid now" records a payment straight away; more payments can be added later. A purchase can be cancelled only while nothing is paid and the goods are still in stock.
- Permission to add purchases: Super Admin, Manager, Accountant, Stock Manager (`purchases.create`).

## Stock statements
Tap a stock item (Stock list or the Design-wise tab) to see its **statement**: opening stock, made from a design, bought (purchase number), sold (bill number), used in a design, the balance after every line, and the stock value at cost and at selling rate. Date range filter. Download as Excel or PDF with the item photo.

## Cash book (More > Cashbook)
- Opening balance, cash in, cash out, closing balance for Today, This month or any dates. **Cash In** and **Cash Out** buttons add entries by hand.
- Payments received on bills, payments to suppliers and payments on purchases appear by themselves (marked "from a payment" and not editable here). Each payment is posted exactly once.
- Run `npm run seed` after updating: it adds cash book entries for payments made earlier.

## Design Book
- Each stage can use **stock** (grey fabric, lace ...): saving takes it out of stock, changing it moves only the difference, removing it gives it back. Not enough stock gives a clear message.
- Each stage can have up to **3 photos** (under Notes), and its **cost is shown in red**. The design shows what has been spent in total and per piece.
- **Delete** next to Update on every stage (except Stock) and **Delete design** at the top. Deleting reverses the supplier costs (the history stays) and returns the stock the stages used. A design that is already in stock cannot be deleted. Needs permission `designs.delete` (Super Admin, Manager).
- A finished design reaches stock with its photo, notes and cost per piece.
- The summary at the top also shows what you will give suppliers.

## Pictures in downloads
Excel, PDF and print versions of the Stock, Supplier, Design Book, Reports and Purchase reports show the small photos. Bills show each item's photo (print / Save as PDF). The Excel-with-pictures library loads only when you download such a file.
