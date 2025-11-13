/**
 * COMPONENT 4 of 9: MULTI-AGENT REASONING SYSTEM
 *
 * Purpose: AI-powered reasoning and decision making
 * Tech: Anthropic Claude / OpenAI GPT-4 + LangChain patterns
 * Cost: ~$50-200/day depending on traffic
 *
 * Philosophy: Different problems need different specialists.
 * This system routes questions to the right AI agent with the right context.
 */

import Anthropic from '@anthropic-ai/sdk';
import { UnifiedContext, contextAssembly } from './context-assembly';

// Agent types - each specialized for different tasks
export type AgentType =
  | 'advisor'    // Advises on customer interventions
  | 'optimizer'  // Optimizes onboarding flows
  | 'predictor'  // Predicts outcomes
  | 'analyst';   // Analyzes patterns and generates insights

export interface AgentRequest {
  agent: AgentType;
  query: string;
  context: UnifiedContext;
  conversationHistory?: Message[];
  options?: {
    temperature?: number;
    maxTokens?: number;
    tools?: Tool[];
  };
}

export interface AgentResponse {
  agent: AgentType;
  answer: string;
  reasoning: string[];
  confidence: number; // 0-1
  toolCalls?: ToolCall[];
  recommendations?: Recommendation[];
  metadata: {
    modelUsed: string;
    tokensUsed: number;
    latencyMs: number;
    cached: boolean;
  };
}

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface Tool {
  name: string;
  description: string;
  parameters: Record<string, any>;
}

interface ToolCall {
  tool: string;
  input: Record<string, any>;
  output: any;
}

interface Recommendation {
  action: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  expectedImpact: string;
  confidence: number;
}

class MultiAgentReasoningSystem {
  private anthropic: Anthropic;
  private responseCache = new Map<string, { response: AgentResponse; expiresAt: number }>();
  private cacheLifetimeMs = 300000; // 5 minutes

  constructor() {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.warn('ANTHROPIC_API_KEY not set - AI reasoning will be simulated');
    }
    this.anthropic = new Anthropic({
      apiKey: apiKey || 'dummy-key',
    });
  }

  /**
   * Main entry point: Ask an agent a question with full context
   */
  async ask(request: AgentRequest): Promise<AgentResponse> {
    const startTime = Date.now();

    // Check cache
    const cacheKey = this.getCacheKey(request);
    const cached = this.responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.response,
        metadata: {
          ...cached.response.metadata,
          cached: true,
        },
      };
    }

    // Route to appropriate agent
    const response = await this.routeToAgent(request, startTime);

    // Cache the response
    this.responseCache.set(cacheKey, {
      response,
      expiresAt: Date.now() + this.cacheLifetimeMs,
    });

    return response;
  }

  /**
   * Route request to the appropriate specialized agent
   */
  private async routeToAgent(request: AgentRequest, startTime: number): Promise<AgentResponse> {
    switch (request.agent) {
      case 'advisor':
        return this.advisorAgent(request, startTime);
      case 'optimizer':
        return this.optimizerAgent(request, startTime);
      case 'predictor':
        return this.predictorAgent(request, startTime);
      case 'analyst':
        return this.analystAgent(request, startTime);
      default:
        throw new Error(`Unknown agent type: ${request.agent}`);
    }
  }

  /**
   * ADVISOR AGENT
   * Advises on customer interventions and support strategies
   */
  private async advisorAgent(request: AgentRequest, startTime: number): Promise<AgentResponse> {
    const systemPrompt = this.buildAdvisorSystemPrompt();
    const userPrompt = this.buildContextualPrompt(request);

    try {
      const message = await this.anthropic.messages.create({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: request.options?.maxTokens || 1024,
        temperature: request.options?.temperature || 0.7,
        system: systemPrompt,
        messages: [
          ...(request.conversationHistory || []),
          { role: 'user', content: userPrompt },
        ],
      });

      const responseText = message.content[0].type === 'text' ? message.content[0].text : '';

      return {
        agent: 'advisor',
        answer: responseText,
        reasoning: this.extractReasoning(responseText),
        confidence: this.estimateConfidence(message, request.context),
        recommendations: this.extractRecommendations(responseText),
        metadata: {
          modelUsed: 'claude-3-5-sonnet-20241022',
          tokensUsed: message.usage.input_tokens + message.usage.output_tokens,
          latencyMs: Date.now() - startTime,
          cached: false,
        },
      };
    } catch (error) {
      console.error('Advisor agent error:', error);
      return this.getFallbackResponse('advisor', request, startTime);
    }
  }

  /**
   * OPTIMIZER AGENT
   * Optimizes onboarding flows and identifies improvements
   */
  private async optimizerAgent(request: AgentRequest, startTime: number): Promise<AgentResponse> {
    const systemPrompt = this.buildOptimizerSystemPrompt();
    const userPrompt = this.buildContextualPrompt(request);

    try {
      const message = await this.anthropic.messages.create({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: request.options?.maxTokens || 1500,
        temperature: request.options?.temperature || 0.5,
        system: systemPrompt,
        messages: [
          ...(request.conversationHistory || []),
          { role: 'user', content: userPrompt },
        ],
      });

      const responseText = message.content[0].type === 'text' ? message.content[0].text : '';

      return {
        agent: 'optimizer',
        answer: responseText,
        reasoning: this.extractReasoning(responseText),
        confidence: this.estimateConfidence(message, request.context),
        recommendations: this.extractRecommendations(responseText),
        metadata: {
          modelUsed: 'claude-3-5-sonnet-20241022',
          tokensUsed: message.usage.input_tokens + message.usage.output_tokens,
          latencyMs: Date.now() - startTime,
          cached: false,
        },
      };
    } catch (error) {
      console.error('Optimizer agent error:', error);
      return this.getFallbackResponse('optimizer', request, startTime);
    }
  }

  /**
   * PREDICTOR AGENT
   * Predicts outcomes and future behavior
   */
  private async predictorAgent(request: AgentRequest, startTime: number): Promise<AgentResponse> {
    const systemPrompt = this.buildPredictorSystemPrompt();
    const userPrompt = this.buildContextualPrompt(request);

    try {
      const message = await this.anthropic.messages.create({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: request.options?.maxTokens || 800,
        temperature: request.options?.temperature || 0.3, // Lower temp for predictions
        system: systemPrompt,
        messages: [
          ...(request.conversationHistory || []),
          { role: 'user', content: userPrompt },
        ],
      });

      const responseText = message.content[0].type === 'text' ? message.content[0].text : '';

      return {
        agent: 'predictor',
        answer: responseText,
        reasoning: this.extractReasoning(responseText),
        confidence: this.estimateConfidence(message, request.context),
        recommendations: this.extractRecommendations(responseText),
        metadata: {
          modelUsed: 'claude-3-5-sonnet-20241022',
          tokensUsed: message.usage.input_tokens + message.usage.output_tokens,
          latencyMs: Date.now() - startTime,
          cached: false,
        },
      };
    } catch (error) {
      console.error('Predictor agent error:', error);
      return this.getFallbackResponse('predictor', request, startTime);
    }
  }

  /**
   * ANALYST AGENT
   * Analyzes patterns and generates strategic insights
   */
  private async analystAgent(request: AgentRequest, startTime: number): Promise<AgentResponse> {
    const systemPrompt = this.buildAnalystSystemPrompt();
    const userPrompt = this.buildContextualPrompt(request);

    try {
      const message = await this.anthropic.messages.create({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: request.options?.maxTokens || 2000,
        temperature: request.options?.temperature || 0.6,
        system: systemPrompt,
        messages: [
          ...(request.conversationHistory || []),
          { role: 'user', content: userPrompt },
        ],
      });

      const responseText = message.content[0].type === 'text' ? message.content[0].text : '';

      return {
        agent: 'analyst',
        answer: responseText,
        reasoning: this.extractReasoning(responseText),
        confidence: this.estimateConfidence(message, request.context),
        recommendations: this.extractRecommendations(responseText),
        metadata: {
          modelUsed: 'claude-3-5-sonnet-20241022',
          tokensUsed: message.usage.input_tokens + message.usage.output_tokens,
          latencyMs: Date.now() - startTime,
          cached: false,
        },
      };
    } catch (error) {
      console.error('Analyst agent error:', error);
      return this.getFallbackResponse('analyst', request, startTime);
    }
  }

  /**
   * Build system prompts for each agent type
   */
  private buildAdvisorSystemPrompt(): string {
    return `You are an expert customer success advisor specializing in onboarding optimization.

Your role:
- Analyze customer behavior and identify risks
- Recommend personalized interventions
- Predict abandonment probability
- Suggest optimal communication timing and messaging

Guidelines:
- Be specific and actionable
- Consider individual customer context
- Balance proactive support with avoiding overwhelm
- Think about timing - when is the best moment to intervene?
- Always explain your reasoning

Output format:
1. Analysis of current situation
2. Risk assessment
3. Recommended actions (prioritized)
4. Expected outcomes`;
  }

  private buildOptimizerSystemPrompt(): string {
    return `You are an expert in onboarding flow optimization and conversion rate improvement.

Your role:
- Identify bottlenecks in onboarding flows
- Suggest UX improvements
- Recommend A/B test opportunities
- Find patterns in successful vs unsuccessful journeys

Guidelines:
- Use data-driven insights
- Consider both quick wins and strategic improvements
- Think about the entire customer journey
- Balance simplicity with information gathering
- Quantify expected impact when possible

Output format:
1. Current state analysis
2. Identified opportunities
3. Recommended optimizations (prioritized)
4. Expected impact and metrics`;
  }

  private buildPredictorSystemPrompt(): string {
    return `You are a predictive analytics specialist for customer behavior.

Your role:
- Predict customer outcomes (completion, abandonment, satisfaction)
- Estimate time to completion
- Identify early warning signals
- Assess likelihood of success

Guidelines:
- Base predictions on historical patterns
- Provide confidence intervals
- Explain key factors driving the prediction
- Be conservative - underestimate success, overestimate risks
- Always quantify uncertainty

Output format:
1. Prediction with confidence level
2. Key factors considered
3. Alternative scenarios
4. Recommended monitoring points`;
  }

  private buildAnalystSystemPrompt(): string {
    return `You are a strategic business analyst specializing in customer onboarding intelligence.

Your role:
- Identify patterns and trends
- Generate strategic insights
- Connect dots across different data sources
- Provide executive-level recommendations

Guidelines:
- Think holistically about the business
- Look for non-obvious patterns
- Consider market context
- Prioritize high-impact insights
- Support claims with evidence

Output format:
1. Executive summary
2. Key findings
3. Strategic implications
4. Recommended actions`;
  }

  /**
   * Build contextual prompt with all relevant information
   */
  private buildContextualPrompt(request: AgentRequest): string {
    const ctx = request.context;
    let prompt = `Query: ${request.query}\n\n`;

    prompt += `CONTEXT:\n`;

    // Customer context
    if (ctx.snapshot.customer) {
      const c = ctx.snapshot.customer;
      prompt += `Customer: ${c.name} (${c.email})\n`;
      prompt += `Status: ${c.status}, Step ${c.currentStep}/${c.totalSteps} (${c.progressPercentage}%)\n`;
      prompt += `Time in onboarding: ${Math.round(c.timeInOnboarding)} hours\n`;
      prompt += `Last activity: ${c.lastActivity.toISOString()}\n`;
      prompt += `Recent errors: ${c.errorCount}\n`;
      if (c.financialProfile) {
        prompt += `Financial: Income $${c.financialProfile.income}, DTI ${c.financialProfile.dti}%\n`;
      }
      prompt += `\n`;
    }

    // Organization context
    if (ctx.snapshot.organization) {
      const o = ctx.snapshot.organization;
      prompt += `Organization: ${o.name} (${o.industry})\n`;
      prompt += `Customers: ${o.customerCount.total} total (${o.customerCount.completed} completed, ${o.customerCount.inProgress} in progress)\n`;
      prompt += `Completion rate: ${Math.round(o.completionRate * 100)}%\n`;
      prompt += `Average completion time: ${Math.round(o.averageCompletionTime)} hours\n`;
      if (o.commonStickingPoints.length > 0) {
        prompt += `Common sticking points: ${o.commonStickingPoints.map(s => `Step ${s.step} (${s.count} customers)`).join(', ')}\n`;
      }
      prompt += `\n`;
    }

    // Patterns
    if (ctx.patterns.personal.length > 0 || ctx.patterns.cohort.length > 0) {
      prompt += `PATTERNS:\n`;
      [...ctx.patterns.personal, ...ctx.patterns.cohort].forEach(p => {
        prompt += `- [${p.type}] ${p.description} (confidence: ${Math.round(p.confidence * 100)}%)\n`;
      });
      prompt += `\n`;
    }

    // Recent activity
    if (ctx.signals.recentActivity.length > 0) {
      prompt += `RECENT ACTIVITY:\n`;
      ctx.signals.recentActivity.slice(0, 5).forEach(a => {
        prompt += `- ${a.description} (${a.significance})\n`;
      });
      prompt += `\n`;
    }

    // Predictions
    if (ctx.predictions.abandonmentRisk) {
      prompt += `RISK ASSESSMENT:\n`;
      prompt += `Abandonment risk: ${Math.round(ctx.predictions.abandonmentRisk * 100)}%\n`;
      if (ctx.predictions.recommendedActions.length > 0) {
        prompt += `Suggested actions:\n`;
        ctx.predictions.recommendedActions.forEach(a => {
          prompt += `- [${a.priority}] ${a.description}\n`;
        });
      }
      prompt += `\n`;
    }

    return prompt;
  }

  /**
   * Extract reasoning steps from response
   */
  private extractReasoning(responseText: string): string[] {
    const lines = responseText.split('\n');
    const reasoning: string[] = [];

    for (const line of lines) {
      // Look for numbered lists or bullet points
      if (/^\d+\./.test(line.trim()) || /^[-*]/.test(line.trim())) {
        reasoning.push(line.trim());
      }
    }

    return reasoning.length > 0 ? reasoning : ['Analysis completed'];
  }

  /**
   * Extract recommendations from response
   */
  private extractRecommendations(responseText: string): Recommendation[] {
    const recommendations: Recommendation[] = [];
    const lines = responseText.toLowerCase().split('\n');

    // Simple pattern matching for recommendations
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.includes('recommend') || line.includes('suggest') || line.includes('should')) {
        const priority = this.determinePriority(line);
        recommendations.push({
          action: lines[i].trim(),
          priority,
          expectedImpact: 'To be measured',
          confidence: 0.7,
        });
      }
    }

    return recommendations;
  }

  private determinePriority(text: string): 'low' | 'medium' | 'high' | 'critical' {
    if (text.includes('urgent') || text.includes('critical') || text.includes('immediately')) {
      return 'critical';
    }
    if (text.includes('important') || text.includes('high priority')) {
      return 'high';
    }
    if (text.includes('consider') || text.includes('optional')) {
      return 'low';
    }
    return 'medium';
  }

  /**
   * Estimate confidence based on context quality
   */
  private estimateConfidence(message: any, context: UnifiedContext): number {
    let confidence = 0.5;

    // More data = higher confidence
    if (context.snapshot.customer) confidence += 0.1;
    if (context.snapshot.organization) confidence += 0.1;
    if (context.patterns.personal.length > 0) confidence += 0.1;
    if (context.signals.recentActivity.length > 2) confidence += 0.1;

    // Context quality
    if (context.meta.confidence > 0.8) confidence += 0.1;

    return Math.min(confidence, 0.95);
  }

  /**
   * Fallback response when AI is unavailable
   */
  private getFallbackResponse(agent: AgentType, request: AgentRequest, startTime: number): AgentResponse {
    const fallbackAnswers: Record<AgentType, string> = {
      advisor: 'Based on the available data, I recommend monitoring this customer closely and reaching out if they remain inactive for another 24 hours.',
      optimizer: 'The data suggests focusing on simplifying step 4, which appears to be a common sticking point.',
      predictor: 'Without sufficient historical data, I estimate a moderate risk level. Continue monitoring key metrics.',
      analyst: 'Analysis indicates overall healthy performance with opportunities for improvement in conversion rates.',
    };

    return {
      agent,
      answer: fallbackAnswers[agent],
      reasoning: ['Fallback response - AI service unavailable'],
      confidence: 0.3,
      metadata: {
        modelUsed: 'fallback',
        tokensUsed: 0,
        latencyMs: Date.now() - startTime,
        cached: false,
      },
    };
  }

  /**
   * Generate cache key for request
   */
  private getCacheKey(request: AgentRequest): string {
    const contextKey = `${request.context.subject.type}:${request.context.subject.id}`;
    const queryHash = Buffer.from(request.query).toString('base64').substring(0, 20);
    return `${request.agent}:${contextKey}:${queryHash}`;
  }

  /**
   * Convenience methods for common queries
   */
  async adviseOnCustomer(customerId: string, question?: string): Promise<AgentResponse> {
    const context = await contextAssembly.assembleCustomerContext(customerId);
    return this.ask({
      agent: 'advisor',
      query: question || 'What should we do to help this customer succeed?',
      context,
    });
  }

  async predictCustomerOutcome(customerId: string): Promise<AgentResponse> {
    const context = await contextAssembly.assembleCustomerContext(customerId);
    return this.ask({
      agent: 'predictor',
      query: 'What is the likelihood this customer will complete onboarding? When will they complete?',
      context,
    });
  }

  async analyzeOrganization(organizationId: string): Promise<AgentResponse> {
    const context = await contextAssembly.assembleOrganizationContext(organizationId);
    return this.ask({
      agent: 'analyst',
      query: 'Provide strategic insights about this organization\'s onboarding performance.',
      context,
    });
  }

  async optimizeFlow(organizationId: string): Promise<AgentResponse> {
    const context = await contextAssembly.assembleOrganizationContext(organizationId);
    return this.ask({
      agent: 'optimizer',
      query: 'What are the top 3 optimizations we should make to improve conversion?',
      context,
    });
  }

  clearCache() {
    this.responseCache.clear();
  }
}

export const aiAgents = new MultiAgentReasoningSystem();
