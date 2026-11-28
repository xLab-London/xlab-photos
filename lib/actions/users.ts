"use server"
import {redirect} from "next/navigation"
import {headers} from "next/headers"
import {getAuth} from "@/lib/auth/engine"
export async function signOutAction(){await getAuth().api.signOut({headers:await headers()});redirect("/login")}
