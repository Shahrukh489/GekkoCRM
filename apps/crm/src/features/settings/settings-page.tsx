import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/common/page';
import { useAuth } from '@/hooks/use-auth';
import { ProfileSettings } from './profile-settings';
import { TeamSettings } from './team-settings';
import { PipelineSettings } from './pipeline-settings';
import { ScoringSettings } from './scoring-settings';
import { ProductSettings } from './product-settings';
import { ListSettings } from './list-settings';
import { LeadCaptureSettings } from './lead-capture-settings';
import { IntegrationsSettings } from './integrations-settings';

export function SettingsPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'profile';
  const admin = can('admin');
  return (
    <>
      <PageHeader title="Settings" description={admin ? 'Configure your CRM. Changes are recorded in the audit log.' : 'Your account preferences.'} />
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList className="mb-6 h-auto flex-wrap">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          {admin && <TabsTrigger value="team">Team</TabsTrigger>}
          {admin && <TabsTrigger value="pipeline">Pipeline</TabsTrigger>}
          {admin && <TabsTrigger value="scoring">Lead scoring</TabsTrigger>}
          {admin && <TabsTrigger value="products">Products & pricing</TabsTrigger>}
          {admin && <TabsTrigger value="lists">Lists</TabsTrigger>}
          <TabsTrigger value="capture">Website lead capture</TabsTrigger>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
        </TabsList>
        <TabsContent value="profile"><ProfileSettings /></TabsContent>
        {admin && <TabsContent value="team"><TeamSettings /></TabsContent>}
        {admin && <TabsContent value="pipeline"><PipelineSettings /></TabsContent>}
        {admin && <TabsContent value="scoring"><ScoringSettings /></TabsContent>}
        {admin && <TabsContent value="products"><ProductSettings /></TabsContent>}
        {admin && <TabsContent value="lists"><ListSettings /></TabsContent>}
        <TabsContent value="capture"><LeadCaptureSettings /></TabsContent>
        <TabsContent value="integrations"><IntegrationsSettings /></TabsContent>
      </Tabs>
    </>
  );
}
