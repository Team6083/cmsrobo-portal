/** One kind of work that waits for the user in a team system. */
export type WidgetRow<Kind extends string = string> = {
  /** Its label, under the widget's name in the locales. */
  kind: Kind;
  count: number;
  /** There may be more than `count`: the API was only asked for so many. */
  more?: boolean;
  /** How many of them are overdue, where the system knows. */
  overdue?: number;
  /** Where in the system's web app it is done, relative to its root. */
  path: string;
};
