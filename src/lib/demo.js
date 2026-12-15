// Demo data so the prototype can be explored with something on screen. Never loaded automatically.
import { initialState } from './calc.js';
import { addMonths, monthOf, todayISO, daysInMonth } from './dates.js';
import { makeTx } from './store.js';

export function demoState(today = todayISO()) {
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const amt = (lo, hi) => Math.round((lo + rand() * (hi - lo)) * 100) / 100;

  const st = initialState();
  st.settings.expectedMonthlyIncome = 12000;
  st.savingsTypes = [
    { id: 'st-bank', name: 'Bank savings', openingBalance: 10000, sortOrder: 0 },
    { id: 'st-emergency', name: 'Emergency fund', openingBalance: 6000, sortOrder: 1 },
    { id: 'st-invest', name: 'Investments', openingBalance: 8500, sortOrder: 2 },
    { id: 'st-car', name: 'Car loan', openingBalance: -22000, sortOrder: 3 },
  ];
  st.incomeTypes = [
    { id: 'it-salary', name: 'Salary', sortOrder: 0 },
    { id: 'it-freelance', name: 'Freelance', sortOrder: 1 },
    { id: 'it-other', name: 'Other income', sortOrder: 2 },
  ];
  st.goals = [
    { id: 'goal-ef', name: 'Six-month safety net', target: 30000, saved: 9000, targetMonth: addMonths(monthOf(today), 14) },
    { id: 'goal-japan', name: 'Trip to Japan', target: 9000, saved: 2500, targetMonth: addMonths(monthOf(today), 5) },
  ];

  const tx = [];
  const add = (date, place, category, amount, extra = {}) => {
    if (date > today) return;
    const t = makeTx({ date, place, category, amount, source: extra.source || 'import', ...extra });
    t.createdAt = `${date}T${String(8 + Math.floor(rand() * 12)).padStart(2, '0')}:00:00.000Z`;
    tx.push(t);
  };
  const cur = monthOf(today);
  for (let back = 2; back >= 0; back--) {
    const m = addMonths(cur, -back);
    const days = daysInMonth(m);
    const d = (n) => `${m}-${String(Math.min(n, days)).padStart(2, '0')}`;
    add(d(1), 'Salary Credit Acme', 'Income', 12000, { incomeTypeId: 'it-salary' });
    if (back === 1) add(d(18), 'Design Project', 'Income', 1800, { incomeTypeId: 'it-freelance' });
    add(d(2), 'Rent Ejari', 'Rent', 3800);
    add(d(3), 'Emergency fund', 'Savings', 1000, { savingsTypeId: 'st-emergency' });
    add(d(3), 'Investments', 'Savings', 1200, { savingsTypeId: 'st-invest' });
    add(d(5), 'Car loan', 'Savings', 900, { savingsTypeId: 'st-car', source: 'manual' });
    add(d(12), 'DEWA', 'Bills & utilities', amt(380, 520));
    add(d(14), 'du', 'Bills & utilities', 299);
    add(d(6), 'Netflix', 'Subscriptions', 39);
    add(d(9), 'Spotify', 'Subscriptions', 21.99);
    add(d(4), 'Fitness First', 'Health & fitness', 350);
    for (let day = 2; day <= days; day += 6 + Math.floor(rand() * 3)) add(d(day), pick(['Carrefour', 'Lulu', 'Spinneys']), 'Groceries', amt(140, 420));
    for (let day = 1; day <= days; day += 1 + Math.floor(rand() * 3)) add(d(day), 'Careem', 'Transport', amt(18, 65));
    add(d(10), 'Salik', 'Transport', 80);
    add(d(16), 'ENOC', 'Transport', amt(110, 160));
    for (let day = 1; day <= days; day += 2 + Math.floor(rand() * 2)) add(d(day), pick(['Starbucks', 'Starbucks', 'Costa', 'Karak House']), 'Cafés', amt(14, 32));
    for (let day = 3; day <= days; day += 4 + Math.floor(rand() * 4)) add(d(day), pick(['Talabat', 'Talabat', 'Deliveroo', 'Al Baik']), 'Dining out', amt(45, 140));
    add(d(20), 'Zara', 'Shopping', amt(180, 450));
    add(d(8), 'Amazon', 'Shopping', amt(60, 240));
    add(d(22), 'Barbershop JLT', 'Salon & grooming', 85);
    add(d(25), 'VOX', 'Entertainment', 120);
    add(d(7), 'Cash withdrawal', 'Cash withdrawals', 200, { source: 'manual' });
    add(d(9), 'Corner shop', 'Groceries', 23.5, { source: 'manual' });
  }
  st.transactions = tx;
  return st;
}
