import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Dialog } from "@mui/material";
import { Trash2, CircleHelp, X } from "lucide-react";

type Question = {
  title: string;
  description: string;
  action: string;
  destructive?: boolean;
};
type Ask = (question: Question) => Promise<boolean>;
const Confirmation = createContext<Ask>(async () => false);
export const useConfirmation = () => useContext(Confirmation);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [question, set] = useState<Question>();
  const pending = useRef<((result: boolean) => void) | null>(null);
  const ask = useCallback<Ask>(
    (q) =>
      new Promise((resolve) => {
        if (pending.current) return resolve(false);
        pending.current = resolve;
        set(q);
      }),
    [],
  );
  useEffect(
    () => () => {
      pending.current?.(false);
      pending.current = null;
    },
    [],
  );
  function finish(answer = false) {
    const resolve = pending.current;
    pending.current = null;
    set(undefined);
    resolve?.(answer);
  }
  return (
    <Confirmation.Provider value={ask}>
      {children}
      {question && (
        <Dialog
          open
          maxWidth={false}
          aria-labelledby="confirm-title"
          aria-describedby="confirm-description"
          onClose={() => finish()}
          slotProps={{ paper: { className: "confirmBox" } }}
        >
          <div className="confirmHead">
            <span className={question.destructive ? "removeIcon" : ""}>
              {question.destructive ? <Trash2 /> : <CircleHelp />}
            </span>
            <h2 id="confirm-title">{question.title}</h2>
            <button
              className="icon"
              aria-label="Dialog schließen"
              onClick={() => finish()}
            >
              <X />
            </button>
          </div>
          <p id="confirm-description">{question.description}</p>
          <div className="confirmActions">
            <button autoFocus className="btn" onClick={() => finish()}>
              Abbrechen
            </button>
            <button
              className={
                question.destructive ? "btn removeAction" : "btn primary"
              }
              onClick={() => finish(true)}
            >
              {question.action}
            </button>
          </div>
        </Dialog>
      )}
    </Confirmation.Provider>
  );
}
