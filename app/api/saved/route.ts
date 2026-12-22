import { getRequestSupabaseClient } from "@/lib/supabase-server";
import { NextResponse } from "next/server";
import { z } from "zod";

const SaveProductSchema = z.object({
  barcode: z.string().trim().max(50).nullable().optional(),
  product_name: z.string().trim().min(1).max(255),
  brand: z.string().trim().max(255).nullable().optional(),
  pack_size: z.string().trim().max(100).nullable().optional(),
  result_json: z.record(z.string(), z.any()).or(z.any()).optional(),
  analysis_data: z.record(z.string(), z.any()).or(z.any()).optional(),
}).refine((val) => val.result_json !== undefined || val.analysis_data !== undefined, {
  message: "Either result_json or analysis_data must be provided",
});

export async function GET(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request);

    if (authError || !user) {
      return NextResponse.json({
        error: "AUTH_REQUIRED",
        message: "Please sign in to view your saved products."
      }, { status: 401 });
    }

    const { data: items, error } = await supabase
      .from("saved_products")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      // Fallback to favorites table if saved_products migration not yet applied
      const { data: favs, error: favErr } = await supabase
        .from("favorites")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (favErr) {
        return NextResponse.json({ error: "DATABASE_ERROR", message: error.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        items: favs || []
      });
    }

    return NextResponse.json({
      success: true,
      items: items || []
    });
  } catch (err: any) {
    return NextResponse.json({ error: "SERVER_ERROR", message: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request);

    if (authError || !user) {
      return NextResponse.json({
        error: "AUTH_REQUIRED",
        message: "Please sign in to save products to your shopping list."
      }, { status: 401 });
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }

    const parsed = SaveProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "INVALID_PAYLOAD", details: parsed.error.format() }, { status: 400 });
    }

    const { barcode, product_name, brand, pack_size } = parsed.data;
    const resolvedResultJson = parsed.data.result_json ?? parsed.data.analysis_data;

    // Duplicate prevention: check existing row for same user by barcode (if non-empty) or normalized product_name
    try {
      const normalizedBarcode = barcode ? barcode.trim() : null;
      if (normalizedBarcode) {
        const { data: existingByBarcode } = await supabase
          .from("saved_products")
          .select("*")
          .eq("user_id", user.id)
          .eq("barcode", normalizedBarcode)
          .maybeSingle();

        if (existingByBarcode) {
          return NextResponse.json({
            success: true,
            alreadySaved: true,
            savedItem: existingByBarcode,
            message: "Product is already in your saved list (0 credits spent)."
          });
        }
      }

      const { data: existingByName } = await supabase
        .from("saved_products")
        .select("*")
        .eq("user_id", user.id)
        .ilike("product_name", product_name.trim())
        .maybeSingle();

      if (existingByName) {
        return NextResponse.json({
          success: true,
          alreadySaved: true,
          savedItem: existingByName,
          message: "Product is already in your saved list (0 credits spent)."
        });
      }
    } catch {
      // Fall through to insert check if fallback table used
    }

    // Zero credits cost: saving is free for authenticated users
    const { data, error } = await supabase
      .from("saved_products")
      .insert({
        user_id: user.id,
        barcode: barcode || null,
        product_name,
        brand: brand || null,
        pack_size: pack_size || null,
        result_json: resolvedResultJson
      })
      .select()
      .single();

    if (error) {
      // Fallback to favorites table if saved_products table is unavailable
      const { data: favData, error: favErr } = await supabase
        .from("favorites")
        .insert({
          user_id: user.id,
          barcode: barcode || null,
          product_name,
          result_json: resolvedResultJson
        })
        .select()
        .single();

      if (favErr) {
        return NextResponse.json({ error: "DATABASE_ERROR", message: error.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        savedItem: favData,
        message: "Product saved to your shopping list (0 credits spent)."
      });
    }

    return NextResponse.json({
      success: true,
      savedItem: data,
      message: "Product saved to your shopping list (0 credits spent)."
    });
  } catch (err: any) {
    return NextResponse.json({ error: "SERVER_ERROR", message: err.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request);

    if (authError || !user) {
      return NextResponse.json({
        error: "AUTH_REQUIRED",
        message: "Please sign in to manage your saved products."
      }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    const barcode = searchParams.get("barcode")?.trim();

    if (!id && !barcode) {
      return NextResponse.json({ error: "MISSING_ID", message: "Product ID or barcode is required." }, { status: 400 });
    }

    let removedCount = 0;

    // Try deleting from saved_products
    const spQuery = supabase
      .from("saved_products")
      .delete({ count: "exact" })
      .eq("user_id", user.id);

    const { error: spErr, count: spCount } = id
      ? await spQuery.eq("id", id)
      : await spQuery.eq("barcode", barcode!);

    if (!spErr && typeof spCount === "number") {
      removedCount += spCount;
    }

    // Also attempt deleting from favorites for backward compatibility
    const favQuery = supabase
      .from("favorites")
      .delete({ count: "exact" })
      .eq("user_id", user.id);

    const { error: favErr, count: favCount } = id
      ? await favQuery.eq("id", id)
      : await favQuery.eq("barcode", barcode!);

    if (!favErr && typeof favCount === "number") {
      removedCount += favCount;
    }

    if (spErr && favErr) {
      return NextResponse.json({ error: "DATABASE_ERROR", message: spErr.message }, { status: 500 });
    }

    if (removedCount === 0) {
      return NextResponse.json({ error: "NOT_FOUND", message: "Saved product not found." }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      removedCount,
      message: "Product removed from your shopping list."
    });
  } catch (err: any) {
    return NextResponse.json({ error: "SERVER_ERROR", message: err.message }, { status: 500 });
  }
}
