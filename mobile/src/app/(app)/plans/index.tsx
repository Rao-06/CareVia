import { PatientsOnly } from '@/features/plan/components/patients-only';
import { PlansScreen } from '@/features/plan/screens/plans-screen';

export default function PlansRoute() {
  return (
    <PatientsOnly>
      <PlansScreen />
    </PatientsOnly>
  );
}
