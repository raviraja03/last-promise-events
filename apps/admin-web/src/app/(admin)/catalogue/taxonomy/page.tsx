import { saveCategory, saveTag } from "@/app/actions/catalogue";
import { ActionForm } from "@/components/forms/ActionForm";
import { type FormField, hidden } from "@/components/forms/fields";
import { AccessDeniedState, Badge, Card, EmptyState, ErrorState, PageHeader } from "@/components/ui";
import type { Category, CategoryNode, Tag } from "@/lib/api/catalogue-types";
import { loadPage, staffApi } from "@/lib/api/staff-admin";
import { hasPermission, requirePermission } from "@/lib/auth/session";

import styles from "../../content.module.css";

export const metadata = { title: "Categories and tags" };

const PATH = "/catalogue/taxonomy";
const ACTIVE_OPTIONS = [
  { value: "true", label: "Active" },
  { value: "false", label: "Inactive (hidden from new events and the website)" },
];

function categoryFields(parents: readonly CategoryNode[], category?: Category): FormField[] {
  return [
    ...(category ? [hidden("id", category.id)] : []),
    { name: "name", label: "Name", required: true, maxLength: 120, defaultValue: category?.name },
    {
      name: "parentId",
      label: "Parent",
      type: "select",
      defaultValue: category?.parentId ?? "",
      options: [
        { value: "", label: "None (top-level category)" },
        ...parents.filter((p) => p.id !== category?.id).map((p) => ({ value: p.id, label: p.name })),
      ],
      hint: "Two levels only: a category, and its subcategories.",
    },
    {
      name: "slug",
      label: "Slug",
      maxLength: 80,
      defaultValue: category?.slug,
      hint: "Left blank on a new category, it is made from the name.",
    },
    {
      name: "description",
      label: "Description",
      type: "textarea",
      maxLength: 500,
      defaultValue: category?.description ?? "",
    },
    {
      name: "sortOrder",
      label: "Sort order",
      inputMode: "numeric",
      defaultValue: String(category?.sortOrder ?? 0),
    },
    ...(category
      ? [
          {
            name: "isActive",
            label: "Status",
            type: "select" as const,
            options: ACTIVE_OPTIONS,
            defaultValue: String(category.isActive),
          },
        ]
      : []),
  ];
}

export default async function TaxonomyPage() {
  const { session, allowed } = await requirePermission("catalogue.manage", PATH);
  if (!allowed) return <AccessDeniedState permission="catalogue.manage" />;
  const categories = await loadPage<CategoryNode[]>("/admin/categories", PATH);
  if (categories.kind === "denied") return <AccessDeniedState permission="catalogue.manage" />;
  if (categories.kind === "error") return <ErrorState reference={categories.failure.requestId} />;
  const tags = await staffApi<Tag[]>("/admin/tags");
  const canManage = hasPermission(session, "catalogue.manage");
  const tree = categories.data;

  const row = (category: Category, depth: number) => (
    <tr key={category.id}>
      <td>
        {depth ? <span className={styles.indent}>↳ </span> : null}
        <strong>{category.name}</strong>
        <div className={styles.muted}>{category.slug}</div>
      </td>
      <td>
        <Badge tone={category.isActive ? "success" : "neutral"}>
          {category.isActive ? "active" : "inactive"}
        </Badge>
      </td>
      <td>{category.sortOrder}</td>
      <td>
        {canManage ? (
          <details className={styles.details}>
            <summary>Edit</summary>
            <ActionForm
              action={saveCategory}
              submitLabel="Save category"
              fields={categoryFields(tree, category)}
            />
          </details>
        ) : null}
      </td>
    </tr>
  );

  return (
    <>
      <PageHeader
        eyebrow="Catalogue"
        title="Categories and tags"
        description="Every event belongs to one category or subcategory and can carry up to 20 tags. Changes are recorded in the audit log."
      />
      <div className={styles.columns}>
        <div className={styles.stack}>
          <Card title="Categories">
            {tree.length === 0 ? (
              <EmptyState title="No categories" description="Add the first category." />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Category</th>
                      <th scope="col">Status</th>
                      <th scope="col">Order</th>
                      <th scope="col">
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {tree.flatMap((parent) => [
                      row(parent, 0),
                      ...parent.children.map((child) => row(child, 1)),
                    ])}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Tags">
            {!tags.ok ? (
              <ErrorState reference={tags.requestId} />
            ) : tags.data.length === 0 ? (
              <EmptyState title="No tags" description="Tags help customers search, e.g. outdoor or family." />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Tag</th>
                      <th scope="col">Slug</th>
                      <th scope="col">
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {tags.data.map((tag) => (
                      <tr key={tag.id}>
                        <td>{tag.name}</td>
                        <td className={styles.mono}>{tag.slug}</td>
                        <td>
                          {canManage ? (
                            <details className={styles.details}>
                              <summary>Edit</summary>
                              <ActionForm
                                action={saveTag}
                                submitLabel="Save tag"
                                fields={[
                                  hidden("id", tag.id),
                                  {
                                    name: "name",
                                    label: "Name",
                                    required: true,
                                    maxLength: 80,
                                    defaultValue: tag.name,
                                  },
                                  { name: "slug", label: "Slug", maxLength: 60, defaultValue: tag.slug },
                                ]}
                              />
                            </details>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
        {canManage ? (
          <div className={styles.stack}>
            <Card title="Add a category">
              <ActionForm action={saveCategory} submitLabel="Add category" fields={categoryFields(tree)} />
            </Card>
            <Card title="Add a tag">
              <ActionForm
                action={saveTag}
                submitLabel="Add tag"
                fields={[
                  { name: "name", label: "Name", required: true, maxLength: 80 },
                  {
                    name: "slug",
                    label: "Slug",
                    maxLength: 60,
                    hint: "Left blank, it is made from the name.",
                  },
                ]}
              />
            </Card>
          </div>
        ) : null}
      </div>
    </>
  );
}
