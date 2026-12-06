import type { Customer } from "@fixtures";
import type {
  VirtoCommerceCustomerModuleCoreModelMember as Member,
  VirtoCommercePlatformCoreSecurityPermission as Permission,
} from "@rest/generated/platform.ts";
import type { HttpClient } from "@virtocommerce/test-automation-framework/http";

import { comparableAddress, memberAddressInput, newMemberAddress } from "@builders/address.ts";
import { STORE_ADMINISTRATOR } from "@dataset/users.ts";
import { expect, test } from "@fixtures";
import {
  AddAddressToFavoritesDocument,
  DeleteMemberAddressesDocument,
  GetContactAddressesDocument,
  RemoveAddressFromFavoritesDocument,
  UpdateMemberAddressesDocument,
} from "@graphql/generated/graphql.ts";

// Changing or deleting existing organization addresses needs xapi:my_organization:edit (organization maintainer);
// any member may add new organization addresses (the storefront saves checkout addresses there).
const MAINTAINER_ROLE = "role-org-maintainer";
const ADDRESS_EDIT_PERMISSION = "xapi:my_organization:address:edit";
// Builds of Profile xAPI before the organization address permission let any member change these addresses:
// the tests of the new rules run only where the permission is registered.
const ADDRESS_RULES_MISSING = `Profile xAPI does not register ${ADDRESS_EDIT_PERMISSION} yet`;

async function addressRulesEnforced(api: HttpClient): Promise<boolean> {
  const permissions = (await api.get("/api/platform/security/permissions")).expectOk().json<Permission[]>();
  return permissions.some(({ name }) => name === ADDRESS_EDIT_PERMISSION);
}

const OWNERS = [
  { owner: "contact", memberOf: (customer: Customer) => customer.contactId, managerRole: undefined },
  { owner: "organization", memberOf: (customer: Customer) => customer.organizationId, managerRole: MAINTAINER_ROLE },
] as const;

test.describe("member addresses (customer of their own)", () => {
  test.use({ user: STORE_ADMINISTRATOR });

  for (const { owner, memberOf, managerRole } of OWNERS) {
    test(`add an address to the ${owner}`, async ({ arrange }) => {
      const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
      const draft = newMemberAddress(`test-${owner}-address`);

      const { updateMemberAddresses } = await test.step(`act: save the address on the ${owner}`, () =>
        customer.graphql.execute(UpdateMemberAddressesDocument, {
          command: { memberId: memberOf(customer), addresses: [draft] },
        }));

      await test.step(`assert: the ${owner} has the address`, () => {
        expect(
          updateMemberAddresses?.addresses?.items?.find((address) => address?.description === draft.description),
        ).toMatchObject(comparableAddress(draft));
      });
    });

    test(`remove an address of the ${owner}`, async ({ api, arrange }) => {
      const customer = await test.step("arrange: a customer of their own", () =>
        arrange.customers.customer(managerRole ? { role: managerRole } : {}));
      const address = await test.step(`arrange: an address of the ${owner}`, () =>
        arrange.customers.memberAddress(customer, memberOf(customer), newMemberAddress(`test-${owner}-address`)));

      const { deleteMemberAddresses } = await test.step("act: delete the address", () =>
        customer.graphql.execute(DeleteMemberAddressesDocument, {
          command: { memberId: memberOf(customer), addresses: [memberAddressInput(address)] },
        }));

      await test.step(`assert: the ${owner} no longer has the address`, async () => {
        const reloaded = (await api.get(`/api/members/${memberOf(customer)}`)).expectOk().json<Member>();
        expect(deleteMemberAddresses?.addresses?.items?.map((item) => item?.id)).not.toContain(address.id);
        expect(reloaded.addresses?.map(({ description }) => description)).not.toContain(address.description);
      });
    });
  }

  test("update an organization address", async ({ arrange }) => {
    const customer = await test.step("arrange: an organization maintainer", () =>
      arrange.customers.customer({ role: MAINTAINER_ROLE }));
    const address = await test.step("arrange: an organization address", () =>
      arrange.customers.memberAddress(
        customer,
        customer.organizationId,
        newMemberAddress("test-organization-address"),
      ));
    const changes = { city: "Updated City", line1: `2 Updated Street ${address.description}` };

    const { updateMemberAddresses } = await test.step("act: change the city and street", () =>
      customer.graphql.execute(UpdateMemberAddressesDocument, {
        command: {
          memberId: customer.organizationId,
          addresses: [{ ...memberAddressInput(address), ...changes }],
        },
      }));

    await test.step("assert: the address has the new city and street", () => {
      expect(
        updateMemberAddresses?.addresses?.items?.find((item) => item?.description === address.description),
      ).toMatchObject({ id: address.id, ...changes });
    });
  });

  test("deny an organization employee changing or deleting an organization address", async ({ api, arrange }) => {
    test.skip(!(await addressRulesEnforced(api)), ADDRESS_RULES_MISSING);
    const employee = await test.step("arrange: an organization employee", () => arrange.customers.customer());
    const address = await test.step("arrange: an organization address", () =>
      arrange.customers.memberAddress(
        employee,
        employee.organizationId,
        newMemberAddress("test-organization-address"),
      ));

    const { errors: updateErrors } = await test.step("act: change the address", () =>
      employee.graphql.executeRaw(UpdateMemberAddressesDocument, {
        command: {
          memberId: employee.organizationId,
          addresses: [{ ...memberAddressInput(address), city: "Changed" }],
        },
      }));
    const { errors: deleteErrors } = await test.step("act: delete the address", () =>
      employee.graphql.executeRaw(DeleteMemberAddressesDocument, {
        command: { memberId: employee.organizationId, addresses: [memberAddressInput(address)] },
      }));

    await test.step("assert: both are denied", () => {
      expect((updateErrors ?? []).map(({ message }) => message).join(" ")).toMatch(/Forbidden|Access denied/);
      expect((deleteErrors ?? []).map(({ message }) => message).join(" ")).toMatch(/Forbidden|Access denied/);
    });
  });

  test("change and delete an organization address with the address edit permission", async ({ api, arrange }) => {
    test.skip(!(await addressRulesEnforced(api)), ADDRESS_RULES_MISSING);
    const role = await test.step(`arrange: a role with ${ADDRESS_EDIT_PERMISSION}`, () =>
      arrange.security.role([ADDRESS_EDIT_PERMISSION]));
    const member = await test.step("arrange: an organization member with the role", () =>
      arrange.customers.customer({ role: role.id }));
    const address = await test.step("arrange: an organization address", () =>
      arrange.customers.memberAddress(member, member.organizationId, newMemberAddress("test-organization-address")));
    const changes = { city: "Updated City", line1: `3 Updated Street ${address.description}` };

    const { updateMemberAddresses } = await test.step("act: change the address", () =>
      member.graphql.execute(UpdateMemberAddressesDocument, {
        command: { memberId: member.organizationId, addresses: [{ ...memberAddressInput(address), ...changes }] },
      }));
    await test.step("assert: the address has the new city and street", () => {
      expect(
        updateMemberAddresses?.addresses?.items?.find((item) => item?.description === address.description),
      ).toMatchObject({ id: address.id, ...changes });
    });

    const { deleteMemberAddresses } = await test.step("act: delete the address", () =>
      member.graphql.execute(DeleteMemberAddressesDocument, {
        command: { memberId: member.organizationId, addresses: [memberAddressInput(address)] },
      }));
    await test.step("assert: the organization no longer has the address", () => {
      expect(deleteMemberAddresses?.addresses?.items?.map((item) => item?.id)).not.toContain(address.id);
    });
  });

  test("deny the address edit permission on a colleague's addresses", async ({ api, arrange }) => {
    test.skip(!(await addressRulesEnforced(api)), ADDRESS_RULES_MISSING);
    const role = await test.step(`arrange: a role with ${ADDRESS_EDIT_PERMISSION}`, () =>
      arrange.security.role([ADDRESS_EDIT_PERMISSION]));
    const member = await test.step("arrange: an organization member with the role", () =>
      arrange.customers.customer({ role: role.id }));
    const colleague = await test.step("arrange: a colleague in the same organization", () =>
      arrange.customers.customer({ organizationId: member.organizationId }));

    const { errors } = await test.step("act: add an address to the colleague", () =>
      member.graphql.executeRaw(UpdateMemberAddressesDocument, {
        command: { memberId: colleague.contactId, addresses: [newMemberAddress("test-contact-address")] },
      }));

    await test.step("assert: access is denied", () => {
      expect((errors ?? []).map(({ message }) => message).join(" ")).toMatch(/Forbidden|Access denied/);
    });
  });

  test("add an address to favorites and remove it", async ({ arrange }) => {
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    const { id: addressId } = await test.step("arrange: a contact address", () =>
      arrange.customers.memberAddress(customer, customer.contactId, newMemberAddress("test-contact-address")));

    const { addAddressToFavorites } = await test.step("act: add the address to favorites", () =>
      customer.graphql.execute(AddAddressToFavoritesDocument, { command: { addressId } }));
    await test.step("assert: the address is a favorite", async () => {
      const { contact } = await customer.graphql.execute(GetContactAddressesDocument, { id: customer.contactId });
      expect(addAddressToFavorites).toBe(true);
      expect(contact?.addresses?.items?.find((item) => item?.id === addressId)?.isFavorite).toBe(true);
    });

    const { removeAddressFromFavorites } = await test.step("act: remove the address from favorites", () =>
      customer.graphql.execute(RemoveAddressFromFavoritesDocument, { command: { addressId } }));
    await test.step("assert: the address is no longer a favorite", async () => {
      const { contact } = await customer.graphql.execute(GetContactAddressesDocument, { id: customer.contactId });
      expect(removeAddressFromFavorites).toBe(true);
      expect(contact?.addresses?.items?.find((item) => item?.id === addressId)?.isFavorite).toBe(false);
    });
  });
});
