declare module 'google-trends-api' {
  interface TrendOptions {
    geo?: string;
    hl?: string;
    timezone?: number;
    category?: number | string;
  }

  interface DailyTrendsOptions extends TrendOptions {
    trendDate?: Date;
  }

  interface RealTimeTrendsOptions extends TrendOptions {
    category?: string;
  }

  interface InterestOverTimeOptions extends TrendOptions {
    keyword: string | string[];
    startTime?: Date;
    endTime?: Date;
    granularTimeResolution?: boolean;
  }

  interface RelatedQueriesOptions extends TrendOptions {
    keyword: string | string[];
    startTime?: Date;
    endTime?: Date;
  }

  interface RelatedTopicsOptions extends TrendOptions {
    keyword: string | string[];
    startTime?: Date;
    endTime?: Date;
  }

  interface InterestByRegionOptions extends TrendOptions {
    keyword: string | string[];
    startTime?: Date;
    endTime?: Date;
    resolution?: string;
  }

  interface AutoCompleteOptions {
    keyword: string;
    hl?: string;
  }

  const googleTrends: {
    dailyTrends(options?: DailyTrendsOptions): Promise<string>;
    realTimeTrends(options?: RealTimeTrendsOptions): Promise<string>;
    interestOverTime(options: InterestOverTimeOptions): Promise<string>;
    interestByRegion(options: InterestByRegionOptions): Promise<string>;
    relatedQueries(options: RelatedQueriesOptions): Promise<string>;
    relatedTopics(options: RelatedTopicsOptions): Promise<string>;
    autoComplete(options: AutoCompleteOptions): Promise<string>;
  };

  export = googleTrends;
}
