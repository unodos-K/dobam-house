import { useYear } from '../store/useStore';
import { currentYear, FIRST_YEAR } from '../utils/budgetYear';

export default function YearSelect({ dirty = false, disabled = false }) {
  const { year, setYear } = useYear();
  const years = Array.from({ length: currentYear() + 2 - FIRST_YEAR }, (_, i) => FIRST_YEAR + i);
  return (
    <select aria-label="가계부 연도" value={year} disabled={disabled}
      className="period"
      onChange={event => {
        if (!dirty || window.confirm('저장하지 않은 입력 내용이 사라집니다. 연도를 변경하시겠습니까?')) {
          setYear(Number(event.target.value));
        }
      }}>
      {years.map(y => <option key={y} value={y}>{y}년</option>)}
    </select>
  );
}
