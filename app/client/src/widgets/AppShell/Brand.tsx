export function Brand({ className = '' }: { className?: string }) {
  return <span className={'mm-brand ' + className}>
    <img className="mm-brand-symbol" src="/app-icons/master.svg?v=mm070" alt="" aria-hidden="true" />
    <span className="mm-brand-words">
      <img className="mm-brand-light" src="/app-icons/master-money.svg?v=mm070" alt="MasterMoney" />
      <img className="mm-brand-dark" src="/app-icons/master-money-dark.svg?v=mm070" alt="MasterMoney" />
    </span>
  </span>;
}
