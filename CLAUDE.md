# Duka: backend plan

Agreed on 31 December 2026. This replaces the first plan ("sell by link").

## 1. What Duka is

A simple phone app for small shops in Burundi to know **what is in stock, what was sold and who owes money**. A public link for online orders comes after the shop part works.

- **Shops:** clothes, cosmetics, electronics and food, all counted by piece.
- **Main problem to solve:** owners do not know what is in stock.
- **Selling:** mostly in a physical shop, sometimes without internet.
- **Size to plan for:** 50 to 500 shops in the first year.
- **Price:** free trial, then 20,000 BIF a month. No free plan.

### Who does what

| Action | Owner | Cashier |
|---|---|---|
| Sell and take payments | Yes | Yes |
| Give credit | Yes | Yes |
| Lower a price | Yes | Yes, not below the minimum price |
| Accept link orders | Yes | Yes |
| Add products, add or correct stock | Yes | No |
| Return or cancel a sale | Yes | No |
| See buying prices and profit | Yes | No |
| Manage cashiers and pay the subscription | Yes | No |

One shop has 1 owner and up to 2 active cashiers.

### Not in this version

Weight and expiry dates, several branches, other roles, suppliers, purchase orders, expenses, taxes, OBR invoices, loyalty, promotions, chat, delivery tracking, barcode scanner, receipt printer, buyer accounts, search across shops, SMS codes and an admin website.

**Rule:** nothing from this list is added until real shops ask for it.

## 2. System design

```
Phone web app  ->  one API server  ->  MongoDB Atlas
 (saves sales        (Express,
  during cuts)       GraphQL Yoga)
      |
      +---------->  Cloudinary (photos)
```

| Decision | Choice |
|---|---|
| Server | One, split into feature folders, always on |
| Database | MongoDB replica set (Atlas), because a sale changes several things together |
| Language | TypeScript, Node 26 |
| API | GraphQL |
| Fresh data | The app asks again every so often. No live connection |
| Dates | Stored in UTC. A "day" in reports is Africa/Bujumbura |
| Money | Whole BIF |

**Not needed now:** microservices, Redis, queues, Docker or Kubernetes.

### Offline sales

Only sales work offline. Products, stock, debt payments and returns need internet.

1. The phone creates a unique ID for each sale. A sale sent twice is saved once.
2. A sale made during a cut already happened, so it is **never refused for lack of stock**. Stock may go below zero, and the owner is warned.
3. The sale keeps the price and time from the shop. The server also saves when it received it.
4. A price below the minimum is saved and marked for the owner to see.
5. A broken sale, such as one with an unknown product, is refused with a reason. It stays on the phone and does not block the others.
6. The app always shows "3 sales not sent yet". Signing out must never delete them.
7. iPhones do not sync web apps in the background, so waiting sales are sent while the app is open.

## 3. Data models

Seven models. Every one except `Shop` has a `shopId`.

### Shop
Name, link name, owner, Lumicash number, EcoCash number, `trialEndsAt`, `paidUntil`, `blockedAt`, block reason.

### User
Name, phone (unique in all of Duka), password, role `OWNER` or `CASHIER`, shop, active or not, token version.

Limit accepted for now: one phone number belongs to one shop.

### Product
Name, photo, category as simple text, visible or hidden, pieces in a box (optional), and a list of **variants**. A product without sizes or colours has one variant.

Each variant has: name, selling price, box price (optional), minimum price (optional), average cost, stock, alert level.

Stock is always counted in **pieces**. Selling a box of 24 removes 24.

### StockMovement
Variant, quantity (+ or -), reason, stock after, cost, person, date, link to the sale.

Reasons: `RECEIVED`, `SALE`, `RETURN`, `CANCELLED`, `DAMAGED`, `LOST`, `CORRECTION`. Never edited or deleted.

### Customer
Name, phone (unique in the shop), note.

### Sale
Phone-made ID, source `SHOP` or `LINK`, status, lines, total, customer, payments, returns, person, time sold, time received.

- **Line:** product and variant names, quantity, unit price and cost **of that day**.
- **Payment:** amount, method (`CASH`, `LUMICASH`, `ECOCASH`), transaction ID, person, date.
- **Return:** lines, value of the items, money given back, method, person, date.

### Subscription
Months, amount, transaction ID (unique in all of Duka), status `PENDING`, `APPROVED` or `REFUSED`, dates covered.

## 4. Business rules

### Stock
- Stock changes only through one function, `changeStock`, which also writes the movement. Both are saved together or not at all.
- "Almost finished" means stock at or below the alert level.
- Products are hidden, not deleted.

### Average cost and profit
- New stock: `(old stock x old average + new quantity x new price) / total quantity`.
- If the old stock is zero or less, the average becomes the new buying price.
- Profit = sale price minus the cost saved on the line. Returned items are removed from it.

### Sales
- **In the shop:** saved as `COMPLETED`, and stock goes down.
- **From the link:** `NEW`, then `ACCEPTED` (stock goes down) or `REFUSED`, then `COMPLETED` when delivered.
- **Cancelled:** `CANCELLED`, and stock comes back. Nothing is erased.
- Credit needs a customer name and phone.

### Debt
- Debt = (total - value of returned items) - (payments - money given back), on sales that are not cancelled or refused. It is always calculated, never typed in.
- A return lowers the debt first. Money is given back only if the customer has paid more than the items they keep.
- The WhatsApp reminder is a ready message. The shop presses send.

### Payments
- In the shop, the transaction ID is optional. For link orders it is required.
- The same transaction ID cannot be used for two different customers of a shop.
- Customers pay the shop directly. **Duka never holds their money.**

### Trial and subscription
1. The 7-day trial starts at the first sale, or 14 days after sign-up at the latest.
2. After the trial or a paid period, the shop has 3 more days.
3. Then it is view only: it can see everything and pay, but cannot add or change anything.
4. Offline sales made before the shop became view only are still accepted for 7 days.
5. The owner sends 20,000 BIF by Lumicash or EcoCash and types the transaction ID. You check it and approve it.
6. Data is never deleted because of non-payment.

## 5. API

| Who | Actions |
|---|---|
| Everyone | `register`, `login` |
| Owner and cashier | `me`, `renewLogin`, `products`, `syncSales`, `sales`, `customers`, `debts`, `addPayment`, `reminderLink`, `acceptOrder`, `refuseOrder` |
| Owner only | `saveProduct`, `receiveStock`, `correctStock`, `stockHistory`, `lowStock`, `returnItems`, `cancelSale`, `dailyReport`, `profitReport`, `cashiers`, `saveCashier`, `updateShop`, `paySubscription` |
| Buyers, no login (later) | `publicShop`, `placeOrder`, `orderStatus` |

- All sales use `syncSales`, online or not. One way in means one set of bugs. Up to 50 sales a call, with an answer for each.
- The shop comes from the login, never from the request.
- Lists return 30 items at a time.
- Errors are sent as codes, such as `PHONE_TAKEN`. The app shows them in French, Kirundi, Swahili or English.

## 6. Architecture and code rules

```
Phone app
   |  GraphQL over HTTPS
Resolver     checks login and role
   |
Service      all business rules, takes shopId first
   |
Model        reads and writes MongoDB
```

A layer only calls the one below it. A feature never changes another feature's data directly: `sales` calls `changeStock` in `stock`, and never touches the stock number itself.

```
src/modules/
  auth/  shops/  products/  stock/  sales/  customers/  reports/  subscriptions/
```

1. Resolvers check the login and role, then call a service. They hold no business rules.
2. Each feature has its own tests.
3. A file over about 300 lines is split.
4. One Git branch per step. Idrissa reviews it and merges it into `develop`. `develop` goes into `main` for a release.

### Tools

| Need | Tool | When |
|---|---|---|
| Language | TypeScript, Node 26 | In use |
| Server and API | Express, GraphQL Yoga | In use |
| Database | MongoDB, Mongoose | In use |
| Checking input | Zod | In use |
| Login | JWT, bcryptjs | In use |
| Tests | Node test runner, temporary MongoDB | In use |
| Tests on each push | GitHub Actions | In use |
| Photos | Cloudinary | Step 3 |
| Error alerts | Sentry | Step 8 |

**Not used:** NestJS, Prisma, Redis, Docker, Firebase or a paid login service.

### Login

A login lasts 30 days and is renewed while the app is used, so an active shop never has to log in again. The app calls `renewLogin` about once a day and keeps the new token. A password reset or a turned-off account stops it at the next connection.

### Hosting

Prices seen on 31 December 2026.

| Part | Testing | Launch |
|---|---|---|
| API server | Own computer | Render, 7 USD a month |
| Database | Atlas Free, 512 MB, no standard backup | Atlas Flex, about 8 to 30 USD a month, daily backup kept up to 8 days |
| Photos | Cloudinary Free, 25 credits a month | Same |

About 15 USD a month at launch, which 3 paying shops cover at the official rate.

## 7. Security and backups

| Risk | Protection |
|---|---|
| One shop sees another's data | Shop taken from the login, plus tests that try to break it |
| Cashier sees profit | The server refuses it, not only the screen |
| Cashier leaves | Owner turns off the login. It stops at the next connection |
| Lost phone | Password reset signs out every phone |
| Password guessing | 10 tries, then a 15-minute block |
| Fake link orders | Limits per phone number and connection |
| Scam shop | You block it, and its link stops working |
| Lost database | Daily backup and one restore test **before** launch |
| Unknown errors | Alert to you, without passwords or customer data |

Admin tasks are small scripts: reset a password, block a shop, approve a payment.

## 8. Build order

Each step is finished, tested and approved before the next.

| Step | What | Finished when |
|---|---|---|
| 1. Base | **Done:** sign-up, login, shop, owner and cashier roles, trial dates, error codes | 21 tests pass |
| 2. Roles | **Done:** adding and turning off cashiers, login renewal, automatic tests | A cashier is refused owner actions (34 tests pass) |
| 3. Products and stock | Variants, boxes, receiving, corrections, history, alerts | Stock always equals the sum of its movements |
| 4. Sales | `syncSales`, customers, credit, minimum price | The same sale sent 5 times is saved once |
| 5. Money | Payments, debts, returns, cancelling, reminder | Debt is right after part payment and return |
| 6. Reports | Daily total per cashier, profit per product | The numbers match a day calculated by hand |
| 7. Subscription | Trial end, view only, payment approval | An unpaid shop can see but not sell |
| 8. Launch | Server, backups, alerts, photos | A backup has been restored successfully |
| 9. Shop link | Public shop, orders, tracking | Two buyers cannot both get the last item |

**Decided in Step 1:** phones are 8-digit Burundi numbers, stored as `+257XXXXXXXX`. Passwords have at least 8 characters. The link name is made from the shop name and stays the same if the shop is renamed. The Postman requests are in `postman/`.

The phone app has its own plan, made after the backend.

## 9. Testing with real shops

1. Start with the 1 or 2 shops you know.
2. Sit with them while they add their first 20 products. Every place they stop is something to fix.
3. Success is when they record sales **every day for 2 weeks** without a reminder.
4. Then find 3 more shops, and ask them to pay.
5. If shops stop using it, talk to them before adding features.

## 10. To check before launch

- [ ] BRB: confirm in writing that recording payments without holding money needs no licence
- [ ] OBR or an accountant: confirm the first shops may use Duka without electronic invoices, and call the receipt "reçu"
- [ ] Render and Atlas: check that your card is accepted, and look at the prices again
- [ ] Kirundi and Swahili: have the words read by someone who uses them in a shop
- [ ] Cloudinary: open an account and check the free limits
