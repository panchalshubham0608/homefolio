import { useMemo, useState, type FormEvent } from 'react';
import { useHousehold } from '../../context/HouseholdContext';
import { useMarketQuotes } from '../../context/MarketQuotesContext';
import { STOCK_LOT_TYPE_LABELS } from '../../data/labels';
import type { Investment, StockLot, StockLotType } from '../../types/finance';
import {
  formatSharePrice,
  formatShares,
  todayISO,
} from '../../utils/format';
import {
  containsSensitiveCredentialHint,
  isValidISODate,
  parsePositiveOrZero,
} from '../../utils/validation';
import {
  computeStockPositionFromLots,
  resolveStockPosition,
} from './stockMath';
import { Button } from '../../components/ui/Button';
import { TextAreaField, TextField } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import './StockLotModal.css';

interface StockLotModalProps {
  open: boolean;
  onClose: () => void;
  investment: Investment;
  editingLot?: StockLot;
}

const LOT_TYPES: StockLotType[] = ['buy', 'rsu_vest', 'espp', 'bonus', 'sell'];

export function StockLotModal({
  open,
  onClose,
  investment,
  editingLot,
}: StockLotModalProps) {
  const { addStockLot, updateStockLot } = useHousehold();
  const { quotesBySymbol, usdInrRate } = useMarketQuotes();
  const stock = investment.stock!;
  const isEdit = Boolean(editingLot);

  const [type, setType] = useState<StockLotType>(editingLot?.type ?? 'buy');
  const [date, setDate] = useState(editingLot?.date ?? todayISO());
  const [shares, setShares] = useState(
    editingLot ? String(editingLot.shares) : ''
  );
  const [pricePerShare, setPricePerShare] = useState(
    editingLot ? String(editingLot.pricePerShare) : ''
  );
  const [fees, setFees] = useState(
    editingLot?.fees ? String(editingLot.fees) : ''
  );
  const [notes, setNotes] = useState(editingLot?.notes ?? '');
  const [error, setError] = useState('');

  const currentPos = useMemo(
    () => resolveStockPosition(stock, investment.units),
    [stock, investment.units]
  );

  // Build effective base lots (converts simple holding to opening lot automatically if adding first lot)
  const baseLots = useMemo((): StockLot[] => {
    if (
      stock.entryMode === 'simple' &&
      stock.lots.length === 0 &&
      (investment.units ?? 0) > 0
    ) {
      return [
        {
          id: 'opening_preview',
          type: 'buy',
          date: investment.valuationDate || investment.createdAt || todayISO(),
          shares: investment.units ?? 0,
          pricePerShare: stock.averageBuyPrice ?? 0,
        },
      ];
    }
    return stock.lots;
  }, [stock, investment.units, investment.valuationDate, investment.createdAt]);

  const projectedPos = useMemo(() => {
    const qty = parsePositiveOrZero(shares);
    if (qty === null || qty <= 0) return null;
    const price = type === 'bonus' ? 0 : parsePositiveOrZero(pricePerShare) ?? 0;
    const feesNum = parsePositiveOrZero(fees) ?? 0;
    const draftLot: StockLot = {
      id: editingLot?.id ?? 'draft_preview',
      type,
      date: isValidISODate(date) ? date : todayISO(),
      shares: qty,
      pricePerShare: price,
      ...(feesNum > 0 ? { fees: feesNum } : {}),
    };
    const nextLots = isEdit
      ? baseLots.map((l) => (l.id === editingLot!.id ? draftLot : l))
      : [...baseLots, draftLot];
    return computeStockPositionFromLots(nextLots);
  }, [shares, pricePerShare, fees, type, date, isEdit, editingLot, baseLots]);

  const liveQuote = quotesBySymbol.get(stock.yahooSymbol);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isValidISODate(date)) {
      setError('Enter a valid transaction date.');
      return;
    }
    const qty = parsePositiveOrZero(shares);
    if (qty === null || qty <= 0) {
      setError('Shares / units must be greater than 0.');
      return;
    }
    let priceNum = 0;
    if (type !== 'bonus') {
      const parsedPrice = parsePositiveOrZero(pricePerShare);
      if (parsedPrice === null) {
        setError('Enter a valid price per share (0 or greater).');
        return;
      }
      priceNum = parsedPrice;
    }
    let feesNum: number | undefined;
    if (fees.trim() !== '') {
      const parsedFees = parsePositiveOrZero(fees);
      if (parsedFees === null) {
        setError('Fees must be 0 or greater.');
        return;
      }
      if (parsedFees > 0) feesNum = parsedFees;
    }

    // Validate sell does not exceed shares available on or before that date
    const candidateLot: StockLot = {
      id: editingLot?.id ?? 'new_lot',
      type,
      date,
      shares: qty,
      pricePerShare: priceNum,
      ...(feesNum ? { fees: feesNum } : {}),
    };
    const nextLots = isEdit
      ? baseLots.map((l) => (l.id === editingLot!.id ? candidateLot : l))
      : [...baseLots, candidateLot];
    const chrono = [...nextLots].sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      if (cmp !== 0) return cmp;
      if (a.type === 'sell' && b.type !== 'sell') return 1;
      if (a.type !== 'sell' && b.type === 'sell') return -1;
      return 0;
    });
    let running = 0;
    for (const lot of chrono) {
      if (lot.type === 'sell') {
        if (lot.shares > running + 1e-6) {
          setError(
            `Sell quantity exceeds shares held (${formatShares(running)} available on ${lot.date}).`
          );
          return;
        }
        running -= lot.shares;
      } else {
        running += lot.shares;
      }
    }

    const priceHint = {
      price: liveQuote?.price,
      fxRate: usdInrRate ?? undefined,
    };

    const payload: Omit<StockLot, 'id'> = {
      type,
      date,
      shares: qty,
      pricePerShare: priceNum,
      ...(feesNum ? { fees: feesNum } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };

    if (isEdit && editingLot) {
      updateStockLot(investment.id, editingLot.id, payload, priceHint);
    } else {
      addStockLot(investment.id, payload, priceHint);
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Stock Lot' : `Log ${stock.symbol} Transaction`}
      subtitle={`${stock.companyName} (${stock.exchange}) · Currently ${formatShares(
        currentPos.netShares
      )} shares`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="stock-lot-form">
            {isEdit ? 'Update Lot' : 'Save Lot'}
          </Button>
        </>
      }
    >
      <form id="stock-lot-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <div className="stack-xs">
          <span className="field-label">Transaction type</span>
          <div className="lot-type-pills" role="group" aria-label="Lot transaction type">
            {LOT_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                className={`lot-type-pill ${t === 'sell' ? 'is-sell' : ''} ${
                  type === t ? 'active' : ''
                }`.trim()}
                onClick={() => setType(t)}
              >
                {STOCK_LOT_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </div>

        <div className="form-grid-2">
          <TextField
            id="stock-lot-date"
            label="Transaction date"
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <TextField
            id="stock-lot-shares"
            label="Shares / units"
            type="number"
            step="any"
            min={0}
            required
            placeholder="e.g. 25"
            value={shares}
            onChange={(e) => setShares(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          {type === 'bonus' ? (
            <TextField
              id="stock-lot-price"
              label={`Price (${stock.currency})`}
              value="0 (Bonus / Split)"
              disabled
            />
          ) : (
            <TextField
              id="stock-lot-price"
              label={
                type === 'rsu_vest'
                  ? `Vest FMV / share (${stock.currency})`
                  : type === 'sell'
                    ? `Sell price / share (${stock.currency})`
                    : `Buy price / share (${stock.currency})`
              }
              type="number"
              step="any"
              min={0}
              required
              placeholder={
                liveQuote ? String(liveQuote.price) : stock.currency === 'USD' ? '185.00' : '1500'
              }
              value={pricePerShare}
              onChange={(e) => setPricePerShare(e.target.value)}
            />
          )}
          <TextField
            id="stock-lot-fees"
            label={`Brokerage / fees (${stock.currency}, opt.)`}
            type="number"
            step="any"
            min={0}
            placeholder="0"
            value={fees}
            onChange={(e) => setFees(e.target.value)}
          />
        </div>

        <TextAreaField
          id="stock-lot-notes"
          label="Notes (optional)"
          placeholder="e.g. Q4 RSU vest after tax sell-to-cover"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          warning={
            containsSensitiveCredentialHint(notes)
              ? 'Never store broker passwords, TPINs, or OTPs here.'
              : undefined
          }
        />

        {projectedPos ? (
          <div className="lot-impact-box">
            <div className="lot-impact-col">
              <span className="lot-impact-label">Before</span>
              <span className="lot-impact-val tabular-nums">
                {formatShares(currentPos.netShares)} shares
              </span>
              <span className="lot-impact-sub tabular-nums">
                Avg{' '}
                {currentPos.avgBuyPriceNative !== null
                  ? formatSharePrice(currentPos.avgBuyPriceNative, stock.currency)
                  : '—'}
              </span>
            </div>
            <div className="lot-impact-col">
              <span className="lot-impact-label">After this lot</span>
              <span className="lot-impact-val tabular-nums">
                {formatShares(projectedPos.netShares)} shares
              </span>
              <span className="lot-impact-sub tabular-nums">
                Avg{' '}
                {projectedPos.avgBuyPriceNative !== null
                  ? formatSharePrice(projectedPos.avgBuyPriceNative, stock.currency)
                  : '—'}
              </span>
            </div>
          </div>
        ) : null}

        {error ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </form>
    </Modal>
  );
}
