import { PatientsOnly } from '@/features/plan/components/patients-only';
import { PayScreen } from '@/features/plan/screens/pay-screen';

export default function PayRoute() {
  return (
    <PatientsOnly>
      <PayScreen />
    </PatientsOnly>
  );
}
