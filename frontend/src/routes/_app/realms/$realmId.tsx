import { createFileRoute } from "@tanstack/react-router";

import { RealmPage } from "@/features/realms/realm-page";

export const Route = createFileRoute("/_app/realms/$realmId")({
  staticData: { title: "Realm" },
  component: ShowRealm,
});

function ShowRealm() {
  return <RealmPage id={Route.useParams().realmId} />;
}
