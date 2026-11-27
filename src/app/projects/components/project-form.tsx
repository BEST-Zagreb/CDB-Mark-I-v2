"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  projectSchema,
  createProjectSchema,
  type ProjectFormData,
} from "@/types/project";

import {
  MultiSelect,
  MultiSelectContent,
  MultiSelectGroup,
  MultiSelectItem,
  MultiSelectTrigger,
  MultiSelectValue,
} from "@/components/ui/multi-select";

import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/utils";

import { useUsers } from "@/app/users/hooks/use-users";




interface ProjectFormProps {
  initialData?: ProjectFormData | null;
  onSubmit: (data: ProjectFormData) => Promise<void>;
  isLoading?: boolean;
  canManageResponsibles?: boolean;
}

export function ProjectForm({
  initialData,
  onSubmit,
  isLoading = false,
  canManageResponsibles = false,
}: ProjectFormProps) {
  const schema = canManageResponsibles ? createProjectSchema : projectSchema;
  const form = useForm<ProjectFormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: initialData?.name || "",
      frGoal: initialData?.frGoal ?? null,
      responsibleUserIds: initialData?.responsibleUserIds ?? [],
    },
  });

  const usersQuery = useUsers();
  const originalResponsibleIds = new Set(initialData?.responsibleUserIds ?? []);
  const selectableUsers = (usersQuery.data ?? []).filter((user) => !user.isLocked || originalResponsibleIds.has(user.id));
  const choicesUnavailable = usersQuery.isLoading || usersQuery.isError;

  const handleSubmit = async (data: ProjectFormData) => {
    if (canManageResponsibles && choicesUnavailable) {
      form.setError("root", { message: "Wait for the user list to load, or retry loading it." });
      return;
    }
    try {
      await onSubmit(data);
      if (!initialData) {
        // Reset form only for new projects
        form.reset();
      }
    } catch (error) {
      form.setError("root", { message: getErrorMessage(error) });
    }
  };

  return (
    <Form {...form}>
      <form
        id="form-dialog-form"
        onSubmit={form.handleSubmit(handleSubmit)}
        className="space-y-6"
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Project Name</FormLabel>
              <FormControl>
                <Input
                  placeholder="Enter project name"
                  {...field}
                  disabled={isLoading}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="frGoal"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Fundraising Goal</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  placeholder="Enter fundraising goal amount"
                  min={0}
                  step={1}
                  max={1000000}
                  {...field}
                  onChange={(e) => {
                    const value = e.target.value;
                    field.onChange(value ? parseFloat(value) : null);
                  }}
                  value={field.value ?? ""}
                  disabled={isLoading}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {canManageResponsibles && (
          <FormField control={form.control} name="responsibleUserIds" render={({ field }) => (
            <FormItem>
              <FormLabel>Project Responsibles</FormLabel>
              <MultiSelect values={field.value ?? []} onValuesChange={field.onChange}>
                <FormControl>
                  <MultiSelectTrigger className="w-full" disabled={isLoading || choicesUnavailable} onBlur={field.onBlur}>
                    <MultiSelectValue placeholder={usersQuery.isLoading ? "Loading people..." : "Select responsible people"}
                      overflowBehavior="wrap" className="min-w-0 flex-1 text-left" clickToRemove={!isLoading} />
                  </MultiSelectTrigger>
                </FormControl>
                <MultiSelectContent>
                  <MultiSelectGroup>
                    {selectableUsers.map((user) => (
                      <MultiSelectItem key={user.id} value={user.id} keywords={[user.fullName, user.email]} badgeLabel={user.fullName} disabled={isLoading}>
                        {user.fullName} ({user.email}){user.isLocked ? " (locked)" : ""}
                      </MultiSelectItem>
                    ))}
                  </MultiSelectGroup>
                </MultiSelectContent>
              </MultiSelect>
              <FormDescription>
                Select the main organiser and fundraising responsible. People removed from this selection remain project team members.
              </FormDescription>
              {usersQuery.isError && (
                <p role="alert" className="text-sm text-destructive">
                  Could not load people. <Button type="button" variant="link" onClick={() => usersQuery.refetch()}>Retry</Button>
                </p>
              )}
              <FormMessage />
            </FormItem>
          )} />
        )}
        {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}
      </form>
    </Form>
  );
}
